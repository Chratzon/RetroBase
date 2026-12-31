package de.retrobase.tv;

import android.content.Context;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Locale;

/** Spiele und Spielstände im privaten Speicher der App. */
final class Library {
    static final int MAX_SIZE = 8 << 20;

    private final File games;
    private final File saves;

    Library(Context context) {
        games = new File(context.getFilesDir(), "spiele");
        saves = new File(context.getFilesDir(), "spielstaende");
        games.mkdirs();
        saves.mkdirs();
    }

    File[] list() {
        File[] files = games.listFiles((dir, name) -> isGameName(name));
        if (files == null) return new File[0];
        Arrays.sort(files, (a, b) -> a.getName().compareToIgnoreCase(b.getName()));
        return files;
    }

    static String title(File game) {
        return game.getName().replaceFirst("\\.[^.]+$", "");
    }

    String savePath(File game) {
        return new File(saves, title(game) + ".sav").getPath();
    }

    byte[] read(File game) throws IOException {
        return Files.readAllBytes(game.toPath());
    }

    void delete(File game) {
        game.delete(); // der Spielstand bleibt
    }

    /** Legt ein Spiel ab. Gibt null zurück oder eine Meldung, warum es nicht geht. */
    synchronized String add(String fileName, byte[] rom) {
        String name = fileName.replaceAll("[^\\p{L}\\p{N} ._()\\[\\]!'&,+-]", "_").replaceFirst("^[. ]+", "");
        if (name.length() > 100) name = name.substring(name.length() - 100).trim();
        if (!isGameName(name) || name.length() < 4) return "Nur Dateien mit der Endung .gb oder .gbc";
        if (!isGame(rom)) return "Das ist keine gültige Spieldatei";
        File tmp = new File(games, "neu.tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(rom);
        } catch (IOException e) {
            tmp.delete();
            return "Speichern fehlgeschlagen: " + e.getMessage();
        }
        if (!tmp.renameTo(new File(games, name))) return "Speichern fehlgeschlagen";
        return null;
    }

    private static boolean isGameName(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        return n.endsWith(".gb") || n.endsWith(".gbc");
    }

    private static boolean isGame(byte[] rom) {
        return rom.length >= 0x8000
                && (rom[0x104] & 0xFF) == 0xCE && (rom[0x105] & 0xFF) == 0xED
                && rom[0x106] == 0x66 && rom[0x107] == 0x66;
    }
}
