package de.retrobase.tv;

import android.content.Context;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.view.Choreographer;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayDeque;
import java.util.concurrent.atomic.AtomicInteger;

import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Rechnet und zeichnet das Spiel. Ein Bild pro Bildwechsel des Fernsehers, angestoßen vom Choreographer:
 * So staut sich kein fertiges Bild an, was sonst zusätzliche Verzögerung wäre.
 */
final class GameView extends GLSurfaceView implements GLSurfaceView.Renderer, Choreographer.FrameCallback {
    interface Listener {
        void onMetrics(String text);
        void onFailed();
    }

    private static final String VERTEX =
            "attribute vec2 p; varying vec2 t; uniform vec2 s;"
            + "void main() { t = vec2(p.x, 1.0 - p.y); gl_Position = vec4((p * 2.0 - 1.0) * s, 0.0, 1.0); }";
    private static final String FRAGMENT =
            "precision mediump float; varying vec2 t; uniform sampler2D x;"
            + "void main() { gl_FragColor = vec4(texture2D(x, t).rgb, 1.0); }";
    private static final int MAX_PENDING = 8;

    private final byte[] rom;
    private final String savePath;
    private final boolean reactionTest;
    private final Listener listener;

    // Eingabe: kommt aus dem UI-Thread
    private final Object inputLock = new Object();
    private int held;
    private int tapped; // seit dem letzten Bild gedrückt, auch wenn schon wieder losgelassen
    private long pressTime; // Nanosekunden, 0 = nichts Neues

    // Takt: Choreographer (UI-Thread) zählt, der Grafik-Thread rechnet
    private final AtomicInteger due = new AtomicInteger();
    private boolean running;
    private long lastVsync;
    private double owed;
    private volatile double displayHz = 60;

    // Ab hier nur Grafik-Thread
    private long engine;
    private ByteBuffer pixels;
    private AudioOut audio;
    private final short[] samples = new short[4096];
    private final Metrics metrics = new Metrics();
    private boolean timestamps;
    private long waitingPress; // Reaktionstest: Taste gedrückt, Bild noch nicht dunkel
    private final ArrayDeque<long[]> pending = new ArrayDeque<>(); // {Bild, Zeitpunkt des Tastendrucks}
    private int program, texture, scaleAt;
    private int width, height;
    private int sinceReport;
    private boolean released;

    GameView(Context context, byte[] rom, String savePath, boolean reactionTest, Listener listener) {
        super(context);
        this.rom = rom;
        this.savePath = savePath;
        this.reactionTest = reactionTest;
        this.listener = listener;
        setEGLContextClientVersion(2);
        setPreserveEGLContextOnPause(true);
        setRenderer(this);
        setRenderMode(RENDERMODE_WHEN_DIRTY);
    }

    // ---------- Steuerung aus dem UI-Thread ----------

    void setRunning(boolean on) {
        if (running == on) return;
        running = on;
        if (on) {
            displayHz = getDisplay() != null ? getDisplay().getRefreshRate() : 60;
            lastVsync = 0;
            owed = 0;
            Choreographer.getInstance().postFrameCallback(this);
        } else {
            Choreographer.getInstance().removeFrameCallback(this);
            due.set(0);
            releaseKeys();
        }
        queueEvent(() -> {
            metrics.restart();
            if (audio == null) return;
            if (on) audio.resume();
            else audio.pause();
        });
    }

    void restartGame() {
        queueEvent(() -> {
            if (engine != 0) Engine.reset(engine);
        });
    }

    /** Beendet das Spiel und schreibt den Spielstand. Danach ist die Ansicht nicht mehr benutzbar. */
    void release(Runnable done) {
        setRunning(false);
        queueEvent(() -> {
            released = true;
            Engine.destroy(engine);
            engine = 0;
            pixels = null;
            if (audio != null) audio.release();
            audio = null;
            done.run();
        });
    }

    void key(int key, boolean down, long eventTimeMs) {
        synchronized (inputLock) {
            if (down && (held & key) == 0) {
                tapped |= key;
                if (pressTime == 0) pressTime = eventTimeMs * 1_000_000L;
            }
            held = down ? held | key : held & ~key;
        }
    }

    void releaseKeys() {
        synchronized (inputLock) {
            held = 0;
            tapped = 0;
            pressTime = 0;
        }
    }

    int heldKeys() {
        synchronized (inputLock) {
            return held;
        }
    }

    @Override
    public void doFrame(long vsync) {
        if (!running) return;
        Choreographer.getInstance().postFrameCallback(this);
        double steps = lastVsync == 0 ? 1 : (vsync - lastVsync) * displayHz / 1e9;
        lastVsync = vsync;
        // Bei rund 60 Hz genau ein Bild pro Bildwechsel, das Spiel läuft dann 0,5 % schneller, aber ohne Ruckler.
        // Bei 50, 100 oder 120 Hz bestimmt das Originaltempo, wann ein Bild fällig ist.
        owed += locked() ? Math.round(steps) : steps * Engine.FPS / displayHz;
        int n = (int) Math.min(3, Math.floor(owed + 1e-6));
        owed = Math.min(1, owed - n);
        if (n > 0) {
            due.addAndGet(n);
            requestRender();
        }
    }

    private boolean locked() {
        return displayHz > 59 && displayHz < 61;
    }

    // ---------- Grafik-Thread ----------

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        if (released) return;
        if (engine == 0) {
            engine = Engine.create(rom, savePath);
            if (engine == 0) {
                post(listener::onFailed);
                return;
            }
            pixels = Engine.pixels(engine);
            audio = new AudioOut();
        }
        program = GLES20.glCreateProgram();
        GLES20.glAttachShader(program, shader(GLES20.GL_VERTEX_SHADER, VERTEX));
        GLES20.glAttachShader(program, shader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT));
        GLES20.glLinkProgram(program);
        GLES20.glUseProgram(program);
        scaleAt = GLES20.glGetUniformLocation(program, "s");

        FloatBuffer corners = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer();
        corners.put(new float[] {0, 0, 1, 0, 0, 1, 1, 1}).position(0);
        int at = GLES20.glGetAttribLocation(program, "p");
        GLES20.glEnableVertexAttribArray(at);
        GLES20.glVertexAttribPointer(at, 2, GLES20.GL_FLOAT, false, 0, corners);

        int[] id = new int[1];
        GLES20.glGenTextures(1, id, 0);
        texture = id[0];
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texture);
        for (int p : new int[] {GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_TEXTURE_MAG_FILTER}) {
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, p, GLES20.GL_NEAREST);
        }
        for (int p : new int[] {GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_TEXTURE_WRAP_T}) {
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, p, GLES20.GL_CLAMP_TO_EDGE);
        }
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, Engine.WIDTH, Engine.HEIGHT, 0,
                GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null);
        GLES20.glClearColor(0, 0, 0, 1);
    }

    private static int shader(int type, String source) {
        int s = GLES20.glCreateShader(type);
        GLES20.glShaderSource(s, source);
        GLES20.glCompileShader(s);
        return s;
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int w, int h) {
        width = w;
        height = h;
        GLES20.glViewport(0, 0, w, h);
        pending.clear();
        timestamps = Engine.enableTimestamps();
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        long start = System.nanoTime();
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
        if (engine == 0) return;
        int n = due.getAndSet(0);
        for (int i = 0; i < n; i++) runFrame();

        GLES20.glTexSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, Engine.WIDTH, Engine.HEIGHT,
                GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels);
        // Ganzzahlig vergrößern, damit alle Bildpunkte gleich groß sind
        int zoom = Math.max(1, Math.min(width / Engine.WIDTH, height / Engine.HEIGHT));
        GLES20.glUniform2f(scaleAt, (float) zoom * Engine.WIDTH / width, (float) zoom * Engine.HEIGHT / height);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);

        long end = System.nanoTime();
        if (n > 0) metrics.frame(end, (end - start) / 1e6, n - 1);
        collectLatency();
        if (n > 0 && ++sinceReport >= 30) {
            sinceReport = 0;
            String text = metrics.text(displayHz, audio.bufferedMs());
            post(() -> listener.onMetrics(text));
        }
    }

    private void runFrame() {
        int keys;
        long press;
        synchronized (inputLock) {
            keys = held | tapped;
            tapped = 0;
            press = pressTime;
            pressTime = 0;
        }
        // Gegenüberliegende Richtungen gibt es auf dem Original nicht, manche Spiele stürzen damit ab
        if ((keys & (Engine.LEFT | Engine.RIGHT)) == (Engine.LEFT | Engine.RIGHT)) keys &= ~(Engine.LEFT | Engine.RIGHT);
        if ((keys & (Engine.UP | Engine.DOWN)) == (Engine.UP | Engine.DOWN)) keys &= ~(Engine.UP | Engine.DOWN);

        boolean wasDark = reactionTest && isDark();
        Engine.runFrame(engine, keys);

        // Verzögerung: im Reaktionstest bis zum dunklen Bild, sonst bis zum ersten Bild nach der Eingabe
        if (press != 0) waitingPress = press;
        if (waitingPress != 0 && (!reactionTest || (!wasDark && isDark()))) {
            if (timestamps) {
                long id = Engine.nextFrameId();
                if (id >= 0 && pending.size() < MAX_PENDING) pending.add(new long[] {id, waitingPress});
            } else {
                metrics.latency((System.nanoTime() - waitingPress) / 1e6, false);
            }
            waitingPress = 0;
        }

        double base = locked() ? AudioOut.RATE * Engine.FPS / displayHz : AudioOut.RATE;
        Engine.setAudioRate(engine, base * audio.correction());
        audio.write(samples, Engine.readAudio(engine, samples));
    }

    private boolean isDark() {
        return (pixels.get((80 * Engine.WIDTH + 80) * 4) & 0xFF) < 0x80;
    }

    private void collectLatency() {
        while (!pending.isEmpty()) {
            long[] p = pending.peek();
            long shown = Engine.presentTime(p[0]);
            if (shown == -2) return; // noch nicht ausgegeben
            pending.poll();
            if (shown > 0) {
                metrics.latency((shown - p[1]) / 1e6, true);
            } else {
                timestamps = false; // Gerät meldet keine Ausgabezeit
                pending.clear();
            }
        }
    }
}
