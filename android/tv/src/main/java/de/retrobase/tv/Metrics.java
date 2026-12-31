package de.retrobase.tv;

import java.util.Arrays;
import java.util.Locale;

/** Messwerte für die Anzeige im Spiel. Wird nur vom Grafik-Thread benutzt. */
final class Metrics {
    private static final int WINDOW = 120; // Bilder
    private static final int PRESSES = 20;

    private final double[] work = new double[WINDOW];
    private int frames;
    private int missed;
    private long windowStart;
    private double fps, workAverage, workMax;

    private final double[] latency = new double[PRESSES];
    private int presses;
    private boolean atOutput; // false: Zeitpunkt der Ausgabe unbekannt, dann zählt die Abgabe des Bildes

    /** workMs: Rechenzeit für Emulator und Zeichnen, skipped: ausgelassene Bildwechsel. */
    void frame(long now, double workMs, int skipped) {
        if (windowStart == 0) windowStart = now;
        work[frames++] = workMs;
        missed += skipped;
        if (frames < WINDOW) return;
        fps = WINDOW * 1e9 / (now - windowStart);
        workAverage = Arrays.stream(work).average().orElse(0);
        workMax = Arrays.stream(work).max().orElse(0);
        windowStart = now;
        frames = 0;
    }

    void latency(double ms, boolean output) {
        if (ms < 0 || ms > 1000) return;
        if (output != atOutput) presses = 0;
        atOutput = output;
        latency[presses++ % PRESSES] = ms;
    }

    /** Nach einer Pause: angefangene Messung verwerfen. */
    void restart() {
        frames = 0;
        windowStart = 0;
    }

    String text(double displayHz, double audioMs) {
        StringBuilder b = new StringBuilder();
        b.append(String.format(Locale.GERMANY, "Fernseher %.1f Hz · Spiel %.1f Bilder/s\n", displayHz, fps));
        b.append(String.format(Locale.GERMANY, "Rechenzeit %.1f ms, höchstens %.1f ms\n", workAverage, workMax));
        b.append(String.format(Locale.GERMANY, "Ausgelassen %d · Tonpuffer %.0f ms\n", missed, audioMs));
        int n = Math.min(presses, PRESSES);
        if (n == 0) {
            b.append("Verzögerung: Taste drücken");
        } else {
            double[] sorted = Arrays.copyOf(latency, n);
            Arrays.sort(sorted);
            b.append(String.format(Locale.GERMANY, "Verzögerung %.0f ms (%.0f bis %.0f) %s", sorted[n / 2],
                    sorted[0], sorted[n - 1], atOutput ? "bis zum HDMI-Ausgang" : "bis zur Bildabgabe"));
        }
        return b.toString();
    }
}
