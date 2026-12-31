package de.retrobase.tv;

import java.nio.charset.StandardCharsets;

/**
 * Eingebautes Mini-Programm zum Messen: Das Bild ist hell und wird dunkel, solange eine Taste gehalten wird.
 * Damit geht der Test auch ohne eigenes Spiel.
 */
final class TestRom {
    private TestRom() {}

    static byte[] build() {
        byte[] rom = new byte[32768];
        java.util.Arrays.fill(rom, (byte) 0xFF);
        put(rom, 0x100, 0x00, 0xC3, 0x50, 0x01); // nop; jp 0150
        put(rom, 0x104, 0xCE, 0xED, 0x66, 0x66); // daran erkennt mGBA das Format
        byte[] title = "REAKTIONSTEST".getBytes(StandardCharsets.US_ASCII);
        java.util.Arrays.fill(rom, 0x134, 0x14D, (byte) 0);
        System.arraycopy(title, 0, rom, 0x134, title.length);
        int sum = 0;
        for (int a = 0x134; a < 0x14D; a++) sum = sum - (rom[a] & 0xFF) - 1;
        rom[0x14D] = (byte) sum;
        put(rom, 0x150,
                0xF3,                               // di
                0x3E, 0x91, 0xE0, 0x40,             // Bildschirm an
                0xF0, 0x44, 0xFE, 0x90, 0x20, 0xFA, // 0155: warten, bis das Bild fertig ist (LY = 144)
                0x06, 0x00,                         // b = 0
                0x3E, 0x20, 0xE0, 0x00, 0xF0, 0x00, 0xF0, 0x00, 0x2F, 0xE6, 0x0F, 0xB0, 0x47, // Steuerkreuz
                0x3E, 0x10, 0xE0, 0x00, 0xF0, 0x00, 0xF0, 0x00, 0x2F, 0xE6, 0x0F, 0xB0, 0x47, // Tasten
                0x3E, 0x00, 0x28, 0x02, 0x3E, 0xFF, // keine Taste: 00 (hell), sonst FF (dunkel)
                0xE0, 0x47,                         // als Farbtabelle setzen
                0xF0, 0x44, 0xFE, 0x90, 0x28, 0xFA, // warten, bis LY weiterläuft
                0x18, 0xCE);                        // jr 0155
        return rom;
    }

    private static void put(byte[] rom, int at, int... values) {
        for (int i = 0; i < values.length; i++) rom[at + i] = (byte) values[i];
    }
}
