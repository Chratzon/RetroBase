package de.retrobase.tv;

import java.nio.ByteBuffer;

/** Zugang zum nativen Emulator (src/main/cpp). Alle Aufrufe für ein Spiel kommen aus demselben Thread. */
final class Engine {
    static final int WIDTH = 160;
    static final int HEIGHT = 144;
    static final double FPS = 59.7275;

    static final int A = 1, B = 2, SELECT = 4, START = 8, RIGHT = 16, LEFT = 32, UP = 64, DOWN = 128;

    static {
        System.loadLibrary("moredocktv");
    }

    private Engine() {}

    /** 0, wenn die Datei kein Spiel ist. */
    static native long create(byte[] rom, String savePath);
    static native void destroy(long handle);
    static native void reset(long handle);
    static native void runFrame(long handle, int keys);
    static native ByteBuffer pixels(long handle);
    static native void setAudioRate(long handle, double rate);
    static native int readAudio(long handle, short[] stereo);
    static native double benchmark(byte[] rom, int instances, int frames);

    static native boolean enableTimestamps();
    static native long nextFrameId();
    static native long presentTime(long frameId);
}
