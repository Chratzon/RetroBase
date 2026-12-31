"""Macht aus der ihx-Datei von SDCC ein Spiel: kopf.py spiel.ihx spiel.gb"""
import sys

rom = bytearray([0xFF]) * 0x8000
for line in open(sys.argv[1]):
    n, addr, kind = int(line[1:3], 16), int(line[3:7], 16), int(line[7:9], 16)
    if kind == 0:
        assert addr + n <= 0x8000, 'Spiel ist zu groß'
        rom[addr:addr + n] = bytes.fromhex(line[9:9 + 2 * n])
rom[0x104:0x134] = bytes(48)
rom[0x104:0x108] = bytes([0xCE, 0xED, 0x66, 0x66])  # daran erkennen Emulator und TV-App das Format
rom[0x134:0x150] = bytes(28)
rom[0x134:0x13D] = b'MODULFANG'
rom[0x143] = 0xC0  # Farbgerät
rom[0x147] = 0x03  # MBC1 mit Batteriespeicher für den Rekord
rom[0x149] = 0x02  # 8 KB
rom[0x14A] = 0x01
rom[0x14D] = -sum(b + 1 for b in rom[0x134:0x14D]) & 0xFF
total = sum(rom) & 0xFFFF
rom[0x14E:0x150] = total.to_bytes(2, 'big')
open(sys.argv[2], 'wb').write(rom)
