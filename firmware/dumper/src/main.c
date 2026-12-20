// RetroBase cartridge dumper for Raspberry Pi Pico 2 (RP2350).
//
// The Pico shows up with two USB interfaces that speak the same protocol:
// a serial port (CDC ACM) for Web Serial and terminals (try HELP), and a
// vendor interface for WebUSB, which RetroBase uses on Android. Answers go
// back to the interface the command came from.
//
// Protocol: commands are ASCII lines ending in \n or \r. Every answer ends
// with exactly one line starting with "OK" or "ERR". Lines before it are
// informational. Binary data is announced by "DATA <length>\n", followed by
// exactly <length> raw bytes, followed by the final "OK ..." line.
//
//   VERSION            -> OK RETROBASE-DUMPER <version>
//   INFO               -> OK {json header info}
//   ROM [FORCE]        -> DATA n, n bytes, OK crc32=<hex> checksum=ok|bad
//   RAM [FORCE]        -> DATA n, n bytes, OK crc32=<hex>
//   WRITERAM <n>       -> READY, host sends n bytes, OK crc32=<hex>
//   READ <hex> [len]   -> hex dump lines, OK
//   TEST               -> wiring diagnostics (German), OK or ERR
//   PIN <sig>|AUS      -> hold one line active for multimeter checks, OK
//   HELP               -> command list (German), OK
//   BOOTSEL            -> OK, then reboots into the UF2 bootloader
//
// FORCE skips the Nintendo logo check (for bootlegs or debugging).

#include <ctype.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "pico/bootrom.h"
#include "pico/stdlib.h"
#include "tusb.h"

#include "bus.h"
#include "cart.h"
#include "crc32.h"
#include "usb_descriptors.h"

#define FW_VERSION "1.2.0"
#define USB_TIMEOUT_US (3 * 1000 * 1000)

#ifdef PICO_DEFAULT_LED_PIN
#define LED_PIN PICO_DEFAULT_LED_PIN
#endif

static void led(bool on) {
#ifdef LED_PIN
    gpio_put(LED_PIN, on);
#else
    (void)on;
#endif
}

// ---------------------------------------------------------------- USB I/O

typedef enum { CH_CDC, CH_VENDOR } channel_t;
static channel_t channel = CH_CDC; // interface of the command being handled

static uint32_t ch_write_available(void) {
    return channel == CH_CDC ? tud_cdc_write_available() : tud_vendor_write_available();
}
static uint32_t ch_write(const void *p, uint32_t n) {
    return channel == CH_CDC ? tud_cdc_write(p, n) : tud_vendor_write(p, n);
}
static void ch_flush(void) {
    if (channel == CH_CDC) tud_cdc_write_flush();
    else tud_vendor_write_flush();
}
static uint32_t ch_available(void) { return channel == CH_CDC ? tud_cdc_available() : tud_vendor_available(); }
static uint32_t ch_read(void *p, uint32_t n) { return channel == CH_CDC ? tud_cdc_read(p, n) : tud_vendor_read(p, n); }

static bool usb_write(const void *data, size_t len) {
    const uint8_t *p = data;
    absolute_time_t deadline = make_timeout_time_us(USB_TIMEOUT_US);
    while (len > 0) {
        if (!tud_mounted()) return false;
        uint32_t avail = ch_write_available();
        if (avail == 0) {
            ch_flush();
            tud_task();
            if (time_reached(deadline)) return false; // host stopped reading
            continue;
        }
        uint32_t n = ch_write(p, len < avail ? (uint32_t)len : avail);
        p += n;
        len -= n;
        deadline = make_timeout_time_us(USB_TIMEOUT_US);
    }
    return true;
}

static void usb_flush(void) {
    ch_flush();
    tud_task();
}

static void say(const char *fmt, ...) {
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    int n = vsnprintf(buf, sizeof(buf) - 1, fmt, ap);
    va_end(ap);
    if (n < 0) return;
    if (n > (int)sizeof(buf) - 2) n = sizeof(buf) - 2;
    buf[n++] = '\n';
    usb_write(buf, (size_t)n);
    usb_flush();
}

static bool usb_read_exact(uint8_t *dst, size_t len) {
    absolute_time_t deadline = make_timeout_time_us(USB_TIMEOUT_US);
    while (len > 0) {
        tud_task();
        if (!tud_mounted() || time_reached(deadline)) return false;
        uint32_t n = ch_available();
        if (n == 0) continue;
        if (n > len) n = (uint32_t)len;
        n = ch_read(dst, n);
        dst += n;
        len -= n;
        deadline = make_timeout_time_us(USB_TIMEOUT_US);
    }
    return true;
}

// ------------------------------------------------------- streaming helpers

typedef struct {
    uint32_t crc;
    uint32_t count;
} stream_t;

static bool sink_usb(const uint8_t *data, size_t len, void *ctx) {
    stream_t *s = ctx;
    s->crc = crc32_update(s->crc, data, len);
    s->count += (uint32_t)len;
    led((s->count >> 13) & 1); // blink while dumping
    return usb_write(data, len);
}

static bool source_usb(uint8_t *data, size_t len, void *ctx) {
    stream_t *s = ctx;
    if (!usb_read_exact(data, len)) return false;
    s->crc = crc32_update(s->crc, data, len);
    s->count += (uint32_t)len;
    led((s->count >> 10) & 1);
    return true;
}

// ---------------------------------------------------------------- commands

static bool read_cart(cart_info_t *info, bool force) {
    cart_read_header(info);
    if (!info->logo_ok && !force) {
        say("ERR Kein Modul erkannt (Nintendo-Logo falsch). Mit TEST pruefen.");
        return false;
    }
    return true;
}

static void json_string(char *out, size_t cap, const char *s) {
    size_t o = 0;
    for (; *s && o + 3 < cap; s++) {
        if (*s == '"' || *s == '\\') out[o++] = '\\';
        out[o++] = *s;
    }
    out[o] = 0;
}

static void cmd_info(void) {
    cart_info_t info;
    cart_read_header(&info);
    char title[40];
    json_string(title, sizeof(title), info.title);
    say("OK {\"title\":\"%s\",\"type\":%u,\"mapper\":\"%s\",\"rom\":%lu,\"ram\":%lu,"
        "\"battery\":%s,\"cgb\":%u,\"logo\":%s,\"headerChecksum\":%s,\"globalChecksum\":%u}",
        title, info.cart_type, cart_mapper_name(info.mapper), (unsigned long)info.rom_size,
        (unsigned long)info.ram_size, info.has_battery ? "true" : "false", info.cgb_flag,
        info.logo_ok ? "true" : "false", info.header_checksum_ok ? "true" : "false",
        info.global_checksum);
}

static void cmd_rom(bool force) {
    cart_info_t info;
    if (!read_cart(&info, force)) return;
    say("DATA %lu", (unsigned long)info.rom_size);
    stream_t s = {0};
    uint16_t sum = 0;
    bool ok = cart_dump_rom(&info, sink_usb, &s, &sum);
    led(1);
    if (!ok) {
        // The host lost part of the data anyway; it will see the missing OK.
        say("ERR Uebertragung abgebrochen");
        return;
    }
    say("OK crc32=%08lx checksum=%s", (unsigned long)s.crc, sum == info.global_checksum ? "ok" : "bad");
}

static void cmd_ram(bool force) {
    cart_info_t info;
    if (!read_cart(&info, force)) return;
    if (info.ram_size == 0) {
        say("ERR Dieses Modul hat keinen Spielstand-Speicher");
        return;
    }
    say("DATA %lu", (unsigned long)info.ram_size);
    stream_t s = {0};
    bool ok = cart_dump_ram(&info, sink_usb, &s);
    led(1);
    if (!ok) {
        say("ERR Uebertragung abgebrochen");
        return;
    }
    say("OK crc32=%08lx", (unsigned long)s.crc);
}

static void cmd_writeram(const char *arg) {
    cart_info_t info;
    if (!read_cart(&info, false)) return;
    unsigned long n = strtoul(arg, NULL, 10);
    if (info.ram_size == 0) {
        say("ERR Dieses Modul hat keinen Spielstand-Speicher");
        return;
    }
    if (n != info.ram_size) {
        say("ERR Groesse passt nicht: Modul hat %lu Bytes", (unsigned long)info.ram_size);
        return;
    }
    say("READY");
    stream_t s = {0};
    bool ok = cart_write_ram(&info, source_usb, &s);
    led(1);
    if (!ok) {
        say("ERR Daten kamen nicht vollstaendig an, Spielstand ist evtl. beschaedigt");
        return;
    }
    say("OK crc32=%08lx", (unsigned long)s.crc);
}

static void cmd_read(const char *arg) {
    char *end;
    unsigned long addr = strtoul(arg, &end, 16);
    unsigned long len = strtoul(end, NULL, 10);
    if (len == 0) len = 16;
    if (len > 4096) len = 4096;
    bus_idle();
    for (unsigned long a = addr; a < addr + len && a <= 0xFFFF; a += 16) {
        char line[80];
        int o = snprintf(line, sizeof(line), "%04lX:", a);
        for (unsigned long i = a; i < a + 16 && i < addr + len && i <= 0xFFFF; i++) {
            uint8_t v = (i >= 0xA000 && i < 0xC000) ? bus_read_ram((uint16_t)i) : bus_read_rom((uint16_t)i);
            o += snprintf(line + o, sizeof(line) - o, " %02X", v);
        }
        say("%s", line);
    }
    say("OK");
}

static uint8_t swap_bits(uint8_t v, int a, int b) {
    uint8_t ba = (v >> a) & 1, bb = (v >> b) & 1;
    if (ba == bb) return v;
    return (uint8_t)(v ^ ((1u << a) | (1u << b)));
}

// Address of logo byte i with a simulated wiring fault; -1 = outside logo.
static int faulty_index(int i, int kind, int a, int b) {
    unsigned addr = 0x104u + (unsigned)i;
    if (kind == 0) addr &= ~(1u << a);                 // A<a> stuck low
    else if (kind == 1) addr |= 1u << a;               // A<a> stuck high
    else {                                             // A<a> and A<b> swapped
        unsigned ba = (addr >> a) & 1, bb = (addr >> b) & 1;
        if (ba != bb) addr ^= (1u << a) | (1u << b);
    }
    int idx = (int)addr - 0x104;
    return idx >= 0 && idx < 48 ? idx : -1;
}

static bool logo_matches_addr_fault(const uint8_t *got, int kind, int a, int b) {
    for (int i = 0; i < 48; i++) {
        int idx = faulty_index(i, kind, a, b);
        if (idx < 0 || got[i] != cart_nintendo_logo[idx]) return false;
    }
    return true;
}

static void cmd_test(void) {
    cart_info_t info, again;
    cart_read_header(&info);
    cart_read_header(&again);

    say("Header 0x0100-0x014F:");
    for (int r = 0; r < 5; r++) {
        char line[80];
        int o = snprintf(line, sizeof(line), "%04X:", 0x100 + r * 16);
        for (int i = 0; i < 16; i++) o += snprintf(line + o, sizeof(line) - o, " %02X", info.header[r * 16 + i]);
        say("%s", line);
    }

    if (memcmp(info.header, again.header, sizeof(info.header)) != 0)
        say("Achtung: Zwei Lesevorgaenge ergeben unterschiedliche Werte. Wackelkontakt oder fehlende Masse?");

    if (info.logo_ok) {
        say("Nintendo-Logo: ok. Header-Pruefsumme: %s", info.header_checksum_ok ? "ok" : "FALSCH");
        say("Modul: \"%s\", %s, ROM %lu KB, RAM %lu KB%s", info.title, cart_mapper_name(info.mapper),
            (unsigned long)info.rom_size / 1024, (unsigned long)info.ram_size / 1024,
            info.has_battery ? ", mit Batterie" : "");
        if (info.mapper == MAPPER_OTHER) say("Hinweis: Mapper-Typ 0x%02X wird nur versuchsweise unterstuetzt.", info.cart_type);
        say(info.header_checksum_ok ? "OK Verdrahtung sieht gut aus" : "ERR Header-Pruefsumme falsch");
        return;
    }

    const uint8_t *got = &info.header[4];
    say("Nintendo-Logo: FALSCH. Moegliche Ursachen:");
    bool found = false;

    // Same read with weak pull-ups on D0-D7: bytes the cartridge really
    // drives stay the same, undriven (floating) lines turn into 1.
    cart_info_t pulled;
    bus_data_pullups(true);
    sleep_us(50);
    cart_read_header(&pulled);
    bus_data_pullups(false);
    int floating = 0;
    for (int i = 0; i < 0x50; i++) floating += pulled.header[i] != info.header[i] && pulled.header[i] == 0xFF;
    if (floating > 0x50 / 2) {
        say("- Das Modul antwortet nicht: Die Datenleitungen sind offen (%d von 80 Bytes).", floating);
        say("  Ursachen: Modul ohne Strom oder Masse (Schacht-Pin 1 / 32), schmutzige Kontakte,");
        say("  /RD (Schacht-Pin 4) oder A15 (Schacht-Pin 21) kommt nicht an.");
        say("  Mit PIN RD, PIN A15 usw. kannst du jede Leitung mit dem Multimeter pruefen, HELP zeigt wie.");
        say("ERR Modul nicht lesbar");
        return;
    } else if (floating > 4) {
        say("- Das Modul antwortet nur manchmal (%d von 80 Bytes offen): Wackelkontakt, Kontakte reinigen.", floating);
        found = true;
    }

    bool all_same = true;
    for (int i = 1; i < 48; i++) all_same &= got[i] == got[0];
    if (all_same) {
        say("- Das Modul liefert immer 0x%02X: Die Adresse kommt nicht an.", got[0]);
        say("  74HC595 pruefen (Strom, Kerbe, SER/SRCLK/RCLK), mit PIN A0 bis PIN A7 durchmessen.");
        found = true;
    }

    if (!all_same) {
        for (int j = 0; j < 8; j++) {
            int ones = 0;
            for (int i = 0; i < 48; i++) ones += (got[i] >> j) & 1;
            if (ones == 0 || ones == 48) {
                say("- D%d (GP%d, Schacht-Pin %d) haengt immer auf %d", j, 3 + j, 22 + j, ones ? 1 : 0);
                found = true;
            }
        }
        for (int a = 0; a < 8; a++)
            for (int b = a + 1; b < 8; b++) {
                bool match = true;
                for (int i = 0; i < 48 && match; i++) match = got[i] == swap_bits(cart_nintendo_logo[i], a, b);
                if (match) {
                    say("- D%d und D%d sind vertauscht (Schacht-Pins %d und %d)", a, b, 22 + a, 22 + b);
                    found = true;
                }
            }
        // The logo spans 0x104-0x133, so A0-A5 can be checked from it.
        for (int a = 0; a < 6; a++)
            for (int kind = 0; kind < 2; kind++)
                if (logo_matches_addr_fault(got, kind, a, 0)) {
                    say("- A%d (74HC595 Pin %d, Schacht-Pin %d) haengt immer auf %d", a, a == 0 ? 15 : a, 6 + a, kind);
                    found = true;
                }
        for (int a = 0; a < 6; a++)
            for (int b = a + 1; b < 6; b++)
                if (logo_matches_addr_fault(got, 2, a, b)) {
                    say("- A%d und A%d sind vertauscht (Schacht-Pins %d und %d)", a, b, 6 + a, 6 + b);
                    found = true;
                }
    }

    if (!found) {
        say("- Keine einfache Ursache gefunden. Pruefe A6-A15 (A8-A15 an GP14-GP21),");
        say("  /CS (GP13) und das Schieberegister: Pin 16 und 10 an 3,3 V, Pin 8 und 13 an GND,");
        say("  SER an GP0, SRCLK an GP1, RCLK an GP2.");
    }
    say("ERR Modul nicht lesbar");
}

typedef struct {
    const char *name;
    const char *slot_pin;
    const char *hole;
} line_info_t;

static const line_info_t addr_lines[16] = {
    {"A0", "6", "i31"},   {"A1", "7", "a30"},   {"A2", "8", "a31"},   {"A3", "9", "a32"},
    {"A4", "10", "a33"},  {"A5", "11", "a34"},  {"A6", "12", "a35"},  {"A7", "13", "a36"},
    {"A8", "14", "a19"},  {"A9", "15", "a20"},  {"A10", "16", "j20"}, {"A11", "17", "j19"},
    {"A12", "18", "j17"}, {"A13", "19", "j16"}, {"A14", "20", "j15"}, {"A15", "21", "j14"},
};

static bool pin_held;

static void cmd_pin(const char *arg) {
    if (!strcmp(arg, "AUS") || !strcmp(arg, "OFF") || !*arg) {
        pin_held = false;
        bus_idle();
        say("OK Messmodus aus");
        return;
    }
    if (!strcmp(arg, "RD") || !strcmp(arg, "CS")) {
        bool rd = arg[0] == 'R';
        bus_hold(0x0000, rd, !rd);
        pin_held = true;
        say("%s (Schacht-Pin %s, Loch %s) ist jetzt 0 V, %s (Schacht-Pin %s) bleibt bei 3,3 V.",
            rd ? "/RD" : "/CS", rd ? "4" : "5", rd ? "a15" : "a17", rd ? "/CS" : "/RD", rd ? "5" : "4");
        say("Alle Adressleitungen A0-A15 sind 0 V.");
        say("Messen: schwarze Spitze an GND (blaue Leiste), rote Spitze an den Draht.");
        say("OK Mit PIN AUS beenden");
        return;
    }
    for (int k = 0; k < 16; k++) {
        if (strcmp(arg, addr_lines[k].name) != 0) continue;
        bus_hold((uint16_t)(1u << k), false, false);
        pin_held = true;
        say("%s (Schacht-Pin %s, Loch %s) ist jetzt ca. 3,3 V.", addr_lines[k].name, addr_lines[k].slot_pin,
            addr_lines[k].hole);
        say("Alle anderen Adressleitungen sind 0 V, /RD und /CS sind 3,3 V.");
        say("Messen: schwarze Spitze an GND (blaue Leiste), rote Spitze an den Draht.");
        say("Am besten direkt am Kontakt im Schacht messen (ohne Modul), dann ist der ganze Weg geprueft.");
        say("OK Mit PIN AUS beenden");
        return;
    }
    say("ERR Unbekannte Leitung. Moeglich: A0 bis A15, RD, CS, AUS");
}

static void cmd_help(void) {
    say("RetroBase Modul-Leser " FW_VERSION ". Befehle:");
    say("  TEST            Verdrahtung pruefen und Modul anzeigen");
    say("  INFO            Modul-Infos als JSON");
    say("  ROM             Spiel auslesen (Binaerdaten)");
    say("  RAM             Spielstand auslesen (Binaerdaten)");
    say("  WRITERAM <n>    Spielstand zurueckschreiben (n Bytes folgen)");
    say("  READ <hex> [n]  n Bytes ab Adresse anzeigen, z.B. READ 134 16");
    say("  PIN A3          Messmodus: nur A3 auf 3,3 V (A0-A15, RD, CS), PIN AUS beendet");
    say("  VERSION         Firmware-Version");
    say("  BOOTSEL         Neustart in den Update-Modus (neue .uf2 aufspielen)");
    say("OK");
}

static void handle_line(char *line) {
    for (char *p = line; *p; p++) *p = (char)toupper((unsigned char)*p);
    char *arg = strchr(line, ' ');
    if (arg) {
        *arg++ = 0;
        while (*arg == ' ') arg++;
    } else {
        arg = line + strlen(line);
    }
    bool force = strcmp(arg, "FORCE") == 0;

    led(1);
    pin_held = false;
    if (!strcmp(line, "VERSION")) say("OK RETROBASE-DUMPER " FW_VERSION);
    else if (!strcmp(line, "INFO")) cmd_info();
    else if (!strcmp(line, "ROM")) cmd_rom(force);
    else if (!strcmp(line, "RAM")) cmd_ram(force);
    else if (!strcmp(line, "WRITERAM")) cmd_writeram(arg);
    else if (!strcmp(line, "READ")) cmd_read(arg);
    else if (!strcmp(line, "TEST")) cmd_test();
    else if (!strcmp(line, "PIN")) {
        cmd_pin(arg);
        return; // keep the lines where they are
    }
    else if (!strcmp(line, "HELP") || !strcmp(line, "?")) cmd_help();
    else if (!strcmp(line, "BOOTSEL")) {
        say("OK");
        sleep_ms(100);
        reset_usb_boot(0, 0);
    } else say("ERR Unbekannter Befehl, HELP zeigt alle Befehle");
    bus_idle();
}

int main(void) {
    bus_init();
#ifdef LED_PIN
    gpio_init(LED_PIN);
    gpio_set_dir(LED_PIN, GPIO_OUT);
#endif
    tusb_init();

    // One line buffer per interface, so both can be used independently.
    char line[2][64];
    size_t len[2] = {0, 0};
    while (true) {
        tud_task();
        led(tud_mounted());
        for (int ch = 0; ch < 2; ch++) {
            channel = (channel_t)ch;
            uint8_t c;
            while (ch_available() && ch_read(&c, 1) == 1) {
                if (c == '\r' || c == '\n') {
                    if (len[ch] > 0) {
                        line[ch][len[ch]] = 0;
                        handle_line(line[ch]);
                        len[ch] = 0;
                    }
                } else if (len[ch] < sizeof(line[ch]) - 1) {
                    line[ch][len[ch]++] = (char)c;
                }
            }
        }
    }
}

// WebUSB / Windows control requests for the vendor interface.
bool tud_vendor_control_xfer_cb(uint8_t rhport, uint8_t stage, tusb_control_request_t const *request) {
    if (stage != CONTROL_STAGE_SETUP) return true;
    if (request->bmRequestType_bit.type == TUSB_REQ_TYPE_VENDOR && request->bRequest == USB_VENDOR_REQUEST_MICROSOFT &&
        request->wIndex == 7) {
        uint16_t total_len;
        memcpy(&total_len, usb_ms_os_20_desc + 8, 2);
        return tud_control_xfer(rhport, request, (void *)(uintptr_t)usb_ms_os_20_desc, total_len);
    }
    // Accept a CDC-style SET_CONTROL_LINE_STATE sent to the vendor interface.
    if (request->bmRequestType_bit.type == TUSB_REQ_TYPE_CLASS && request->bRequest == 0x22) {
        return tud_control_status(rhport, request);
    }
    return false;
}
