package de.retrobase.tv;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.IOException;
import java.util.Locale;

/** Ein laufendes Spiel mit Menü und Messwerten. */
public class GameActivity extends Activity implements GameView.Listener {
    static final String EXTRA_FILE = "datei"; // fehlt beim Reaktionstest
    private static final int MENU_KEYS = Engine.START | Engine.SELECT;
    private static final int BENCH_FRAMES = 1800; // 30 Sekunden Spielzeit

    private static boolean showMetrics = true;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable menuByPad = this::openMenu;
    private byte[] rom;
    private GameView game;
    private TextView metrics;
    private LinearLayout menu;
    private TextView menuText;
    private Button metricsButton, benchButton;
    private int stick; // Richtungen vom Stick, damit sie die Tasten nicht überschreiben
    private boolean closing;
    private boolean benchRunning;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String path = getIntent().getStringExtra(EXTRA_FILE);
        String savePath = null;
        String title;
        try {
            if (path == null) {
                rom = TestRom.build();
                title = getString(R.string.reaction_test);
            } else {
                Library library = new Library(this);
                File file = new File(path);
                rom = library.read(file);
                savePath = library.savePath(file);
                title = Library.title(file);
            }
        } catch (IOException e) {
            onFailed();
            return;
        }

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prepareDisplay();

        FrameLayout root = new FrameLayout(this);
        game = new GameView(this, rom, savePath, path == null, this);
        root.addView(game);

        metrics = Ui.text(this, "", 14, R.color.text);
        metrics.setBackgroundColor(0xB017131F);
        int pad = Ui.dp(this, 10);
        metrics.setPadding(pad, pad, pad, pad);
        FrameLayout.LayoutParams corner = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START);
        corner.setMargins(Ui.dp(this, 24), Ui.dp(this, 20), 0, 0);
        root.addView(metrics, corner);

        root.addView(buildMenu(title), new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        applyMetrics();
        Toast.makeText(this, R.string.menu_hint, Toast.LENGTH_LONG).show();
    }

    /** 60 Hz und Spielemodus des Fernsehers anfordern, falls er beides kann. */
    private void prepareDisplay() {
        WindowManager.LayoutParams p = getWindow().getAttributes();
        Display display = getWindowManager().getDefaultDisplay();
        Display.Mode now = display.getMode();
        if (Math.abs(now.getRefreshRate() - 60) > 0.5) {
            for (Display.Mode m : display.getSupportedModes()) {
                if (m.getPhysicalWidth() == now.getPhysicalWidth() && m.getPhysicalHeight() == now.getPhysicalHeight()
                        && Math.abs(m.getRefreshRate() - 60) < 0.5) {
                    p.preferredDisplayModeId = m.getModeId();
                }
            }
        }
        if (Build.VERSION.SDK_INT >= 30) p.preferMinimalPostProcessing = true;
        getWindow().setAttributes(p);
    }

    private View buildMenu(String title) {
        menu = new LinearLayout(this);
        menu.setOrientation(LinearLayout.VERTICAL);
        menu.setGravity(Gravity.CENTER);
        menu.setBackgroundColor(0xE617131F);
        menu.addView(Ui.text(this, title, 26, R.color.text), new LinearLayout.LayoutParams(-2, -2));
        menuText = Ui.text(this, "", 16, R.color.muted);
        menuText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.setMargins(0, Ui.dp(this, 8), 0, Ui.dp(this, 16));
        menu.addView(menuText, lp);
        addButton(R.string.resume, v -> closeMenu());
        addButton(R.string.restart, v -> {
            game.restartGame();
            closeMenu();
        });
        metricsButton = addButton(R.string.metrics_off, v -> {
            showMetrics = !showMetrics;
            applyMetrics();
        });
        benchButton = addButton(R.string.bench, v -> runBenchmark());
        addButton(R.string.quit, v -> quit());
        menu.setVisibility(View.GONE);
        return menu;
    }

    private Button addButton(int label, View.OnClickListener action) {
        Button b = Ui.button(this, getString(label), action);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(this, 360), -2);
        lp.setMargins(0, Ui.dp(this, 5), 0, Ui.dp(this, 5));
        menu.addView(b, lp);
        return b;
    }

    private void applyMetrics() {
        metrics.setVisibility(showMetrics ? View.VISIBLE : View.GONE);
        metricsButton.setText(showMetrics ? R.string.metrics_off : R.string.metrics_on);
    }

    private boolean menuOpen() {
        return menu.getVisibility() == View.VISIBLE;
    }

    private void openMenu() {
        if (menuOpen() || closing) return;
        handler.removeCallbacks(menuByPad);
        game.setRunning(false);
        stick = 0;
        menuText.setText(R.string.menu_info);
        menu.setVisibility(View.VISIBLE);
        menu.getChildAt(2).requestFocus();
    }

    private void closeMenu() {
        if (benchRunning) return;
        menu.setVisibility(View.GONE);
        game.setRunning(true);
    }

    private void quit() {
        if (closing || benchRunning) return;
        closing = true;
        game.release(() -> runOnUiThread(this::finish));
    }

    /** Wie viel Luft hat das Gerät? Wichtig für zwei Spiele gleichzeitig auf einem Bildschirm. */
    private void runBenchmark() {
        if (benchRunning) return;
        benchRunning = true;
        benchButton.setText(R.string.bench_running);
        new Thread(() -> {
            double one = Engine.benchmark(rom, 1, BENCH_FRAMES);
            double two = Engine.benchmark(rom, 2, BENCH_FRAMES);
            String text = String.format(Locale.GERMANY,
                    "Ein Spiel: %.0f Bilder/s, das %.1f-Fache des Nötigen\nZwei gleichzeitig: je %.0f Bilder/s, das %.1f-Fache",
                    one, one / Engine.FPS, two, two / Engine.FPS);
            runOnUiThread(() -> {
                benchRunning = false;
                benchButton.setText(R.string.bench);
                menuText.setText(text);
            });
        }, "Leistungstest").start();
    }

    // ---------- Eingabe ----------

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (game == null || closing) return super.dispatchKeyEvent(e);
        int key = Pad.key(e);
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (menuOpen()) {
            boolean back = e.getKeyCode() == KeyEvent.KEYCODE_BACK || e.getKeyCode() == KeyEvent.KEYCODE_BUTTON_B;
            if (!back) return super.dispatchKeyEvent(e);
            if (!down) closeMenu();
            return true;
        }
        if (key != 0) {
            if (e.getRepeatCount() == 0) {
                game.key(key, down, e.getEventTime());
                checkMenuKeys();
            }
            return true;
        }
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK || e.getKeyCode() == KeyEvent.KEYCODE_BUTTON_MODE) {
            if (!down) openMenu();
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (game == null || closing || menuOpen() || !e.isFromSource(InputDevice.SOURCE_JOYSTICK)
                || e.getAction() != MotionEvent.ACTION_MOVE) {
            return super.dispatchGenericMotionEvent(e);
        }
        int now = Pad.directions(e);
        for (int key = Engine.RIGHT; key <= Engine.DOWN; key <<= 1) {
            if (((now ^ stick) & key) != 0) game.key(key, (now & key) != 0, e.getEventTime());
        }
        stick = now;
        return true;
    }

    /** Start und Select zusammen eine Sekunde halten öffnet das Menü, denn Controller haben oft kein „Zurück“. */
    private void checkMenuKeys() {
        handler.removeCallbacks(menuByPad);
        if ((game.heldKeys() & MENU_KEYS) == MENU_KEYS) handler.postDelayed(menuByPad, 1000);
    }

    // ---------- Ansicht ----------

    @Override
    public void onMetrics(String text) {
        metrics.setText(text);
    }

    @Override
    public void onFailed() {
        Toast.makeText(this, R.string.load_failed, Toast.LENGTH_LONG).show();
        finish();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (game == null) return;
        game.onResume();
        if (!menuOpen()) game.setRunning(true);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(menuByPad);
        if (game == null) return;
        if (!closing) openMenu();
        game.onPause();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        // Vom System beendet, ohne „Beenden“: Spielstand trotzdem schreiben
        if (game != null && !closing) game.release(() -> { });
    }
}
