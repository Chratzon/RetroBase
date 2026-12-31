package de.retrobase.tv;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

/** Tonausgabe mit kleinem Puffer. Blockiert nie, damit der Ton das Bild nicht aufhält. */
final class AudioOut {
    static final int RATE = 48000;
    private static final int TARGET = RATE / 25; // angestrebter Vorrat: 40 ms

    private final AudioTrack track;
    private long written;

    AudioOut() {
        AudioFormat format = new AudioFormat.Builder().setSampleRate(RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build();
        int min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
        track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(format)
                .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
                .setBufferSizeInBytes(Math.max(min, TARGET * 4 * 2))
                .build();
        play();
    }

    private void play() {
        short[] silence = new short[TARGET * 2];
        written += Math.max(0, track.write(silence, 0, silence.length, AudioTrack.WRITE_NON_BLOCKING)) / 2;
        track.play();
    }

    void write(short[] samples, int frames) {
        int n = track.write(samples, 0, frames * 2, AudioTrack.WRITE_NON_BLOCKING);
        if (n > 0) written += n / 2;
    }

    private int buffered() {
        return (int) (written - (track.getPlaybackHeadPosition() & 0xFFFFFFFFL));
    }

    double bufferedMs() {
        return buffered() * 1000.0 / RATE;
    }

    /** Faktor nahe 1: etwas mehr Töne erzeugen, wenn der Vorrat schrumpft, sonst etwas weniger. */
    double correction() {
        double error = (TARGET - buffered()) / (double) TARGET;
        return 1 + 0.005 * Math.max(-1, Math.min(1, error));
    }

    void pause() {
        track.pause();
        track.flush();
        written = 0;
    }

    void resume() {
        written = track.getPlaybackHeadPosition() & 0xFFFFFFFFL;
        play();
    }

    void release() {
        track.release();
    }
}
