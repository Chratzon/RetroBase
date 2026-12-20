#include "cart.h"

#include <string.h>

#include "bus.h"

#define CHUNK 256

const uint8_t cart_nintendo_logo[48] = {
    0xCE, 0xED, 0x66, 0x66, 0xCC, 0x0D, 0x00, 0x0B, 0x03, 0x73, 0x00, 0x83,
    0x00, 0x0C, 0x00, 0x0D, 0x00, 0x08, 0x11, 0x1F, 0x88, 0x89, 0x00, 0x0E,
    0xDC, 0xCC, 0x6E, 0xE6, 0xDD, 0xDD, 0xD9, 0x99, 0xBB, 0xBB, 0x67, 0x63,
    0x6E, 0x0E, 0xEC, 0xCC, 0xDD, 0xDC, 0x99, 0x9F, 0xBB, 0xB9, 0x33, 0x3E,
};

const char *cart_mapper_name(mapper_t m) {
    switch (m) {
    case MAPPER_NONE: return "ROM";
    case MAPPER_MBC1: return "MBC1";
    case MAPPER_MBC2: return "MBC2";
    case MAPPER_MBC3: return "MBC3";
    case MAPPER_MBC5: return "MBC5";
    default: return "OTHER";
    }
}

static mapper_t mapper_for_type(uint8_t t) {
    switch (t) {
    case 0x00: case 0x08: case 0x09: return MAPPER_NONE;
    case 0x01: case 0x02: case 0x03: return MAPPER_MBC1;
    case 0x05: case 0x06: return MAPPER_MBC2;
    case 0x0F: case 0x10: case 0x11: case 0x12: case 0x13: return MAPPER_MBC3;
    case 0x19: case 0x1A: case 0x1B: case 0x1C: case 0x1D: case 0x1E: return MAPPER_MBC5;
    default: return MAPPER_OTHER;
    }
}

static bool has_battery(uint8_t t) {
    switch (t) {
    case 0x03: case 0x06: case 0x09: case 0x0D: case 0x0F: case 0x10:
    case 0x13: case 0x1B: case 0x1E: case 0x22: case 0xFC: case 0xFE: case 0xFF:
        return true;
    default:
        return false;
    }
}

static uint32_t rom_size_for(uint8_t code) {
    if (code <= 0x08) return 0x8000u << code;
    switch (code) {
    case 0x52: return 72u * 0x4000;
    case 0x53: return 80u * 0x4000;
    case 0x54: return 96u * 0x4000;
    default: return 0x8000; // unknown: at least the unbanked area
    }
}

static uint32_t ram_size_for(uint8_t code) {
    switch (code) {
    case 0x01: return 2 * 1024;
    case 0x02: return 8 * 1024;
    case 0x03: return 32 * 1024;
    case 0x04: return 128 * 1024;
    case 0x05: return 64 * 1024;
    default: return 0;
    }
}

void cart_read_header(cart_info_t *info) {
    memset(info, 0, sizeof(*info));
    bus_idle();
    for (int i = 0; i < 0x50; i++) info->header[i] = bus_read_rom(0x100 + i);
    const uint8_t *h = info->header; // h[x] == byte at 0x100 + x

    info->logo_ok = memcmp(&h[0x04], cart_nintendo_logo, sizeof(cart_nintendo_logo)) == 0;

    uint8_t x = 0;
    for (int a = 0x34; a <= 0x4C; a++) x = (uint8_t)(x - h[a] - 1);
    info->header_checksum_ok = x == h[0x4D];

    // Title: 0x134-0x143. On CGB games 0x143 is the CGB flag and the last
    // bytes may be a manufacturer code, so stop at the first non-printable.
    int n = 0;
    for (int a = 0x34; a <= 0x43 && n < 16; a++) {
        uint8_t c = h[a];
        if (c < 0x20 || c > 0x7E) break;
        info->title[n++] = (char)c;
    }
    while (n > 0 && info->title[n - 1] == ' ') n--;
    info->title[n] = 0;

    info->cgb_flag = h[0x43];
    info->cart_type = h[0x47];
    info->mapper = mapper_for_type(info->cart_type);
    info->has_battery = has_battery(info->cart_type);
    info->rom_size = rom_size_for(h[0x48]);
    info->ram_size = ram_size_for(h[0x49]);
    if (info->mapper == MAPPER_MBC2) info->ram_size = 512;
    if (info->cart_type == 0xFC) info->ram_size = 128 * 1024; // Pocket Camera
    info->global_checksum = (uint16_t)((h[0x4E] << 8) | h[0x4F]);
}

// Make ROM bank `bank` visible and return the CPU address where it starts.
static uint16_t select_rom_bank(mapper_t m, uint32_t bank) {
    switch (m) {
    case MAPPER_NONE:
        return (uint16_t)(bank * 0x4000);
    case MAPPER_MBC1:
        // Lower 5 bits in 0x2000, upper 2 bits in 0x4000. Bank 0x20/0x40/0x60
        // cannot appear at 0x4000; in mode 1 they show up at 0x0000 instead.
        bus_write_rom(0x6000, (bank & 0x1F) == 0 ? 1 : 0);
        bus_write_rom(0x4000, (uint8_t)((bank >> 5) & 0x03));
        bus_write_rom(0x2000, (uint8_t)(bank & 0x1F));
        return (bank & 0x1F) == 0 ? 0x0000 : 0x4000;
    case MAPPER_MBC2:
        bus_write_rom(0x2100, (uint8_t)(bank & 0x0F)); // A8 must be 1
        return 0x4000;
    case MAPPER_MBC3:
        bus_write_rom(0x2000, (uint8_t)bank);
        return 0x4000;
    default:
        // MBC5: bit 8 in 0x3000, low byte in 0x2000. Writing 0x3000 first
        // keeps MBC1-like mappers (HuC1 etc.) happy, where the whole
        // 0x2000-0x3FFF range is one register and the last write wins.
        bus_write_rom(0x3000, (uint8_t)((bank >> 8) & 1));
        bus_write_rom(0x2000, (uint8_t)bank);
        return 0x4000;
    }
}

static void reset_mapper(mapper_t m) {
    if (m == MAPPER_NONE) return;
    bus_write_rom(0x0000, 0x00); // RAM off
    if (m == MAPPER_MBC1) {
        bus_write_rom(0x6000, 0);
        bus_write_rom(0x4000, 0);
    }
    if (m == MAPPER_MBC2) bus_write_rom(0x2100, 1);
    else {
        if (m != MAPPER_MBC1 && m != MAPPER_MBC3) bus_write_rom(0x3000, 0);
        bus_write_rom(0x2000, 1);
    }
    bus_idle();
}

bool cart_dump_rom(const cart_info_t *info, cart_sink_fn sink, void *ctx, uint16_t *sum) {
    uint8_t buf[CHUNK];
    uint32_t banks = info->rom_size / 0x4000;
    uint16_t s = 0;
    bool ok = true;

    for (uint32_t bank = 0; bank < banks && ok; bank++) {
        uint16_t base = bank == 0 ? 0x0000 : select_rom_bank(info->mapper, bank);
        for (uint32_t off = 0; off < 0x4000 && ok; off += CHUNK) {
            for (uint32_t i = 0; i < CHUNK; i++) {
                uint8_t v = bus_read_rom((uint16_t)(base + off + i));
                buf[i] = v;
                uint32_t abs = bank * 0x4000 + off + i;
                if (abs != 0x14E && abs != 0x14F) s = (uint16_t)(s + v);
            }
            ok = sink(buf, CHUNK, ctx);
        }
    }
    reset_mapper(info->mapper);
    if (sum) *sum = s;
    return ok;
}

// Select RAM bank (MBC1 needs mode 1 for banks other than 0).
static void select_ram_bank(mapper_t m, uint32_t bank) {
    if (m == MAPPER_MBC1) bus_write_rom(0x6000, 1);
    if (m != MAPPER_MBC2) bus_write_rom(0x4000, (uint8_t)bank);
}

static void ram_enable(mapper_t m) {
    if (m != MAPPER_NONE) bus_write_rom(0x0000, 0x0A);
}

bool cart_dump_ram(const cart_info_t *info, cart_sink_fn sink, void *ctx) {
    uint8_t buf[CHUNK];
    bool ok = true;
    uint32_t size = info->ram_size;
    uint32_t per_bank = size < 0x2000 ? size : 0x2000;

    ram_enable(info->mapper);
    for (uint32_t done = 0; done < size && ok;) {
        uint32_t bank = done / 0x2000;
        select_ram_bank(info->mapper, bank);
        for (uint32_t off = 0; off < per_bank && ok; off += CHUNK) {
            uint32_t n = per_bank - off < CHUNK ? per_bank - off : CHUNK;
            for (uint32_t i = 0; i < n; i++) {
                uint8_t v = bus_read_ram((uint16_t)(0xA000 + off + i));
                // MBC2 RAM is 4 bits wide; the upper nibble is undefined.
                buf[i] = info->mapper == MAPPER_MBC2 ? (uint8_t)(v | 0xF0) : v;
            }
            ok = sink(buf, n, ctx);
            done += n;
        }
    }
    reset_mapper(info->mapper);
    return ok;
}

bool cart_write_ram(const cart_info_t *info, cart_source_fn source, void *ctx) {
    uint8_t buf[CHUNK];
    bool ok = true;
    uint32_t size = info->ram_size;
    uint32_t per_bank = size < 0x2000 ? size : 0x2000;

    ram_enable(info->mapper);
    for (uint32_t done = 0; done < size && ok;) {
        uint32_t bank = done / 0x2000;
        select_ram_bank(info->mapper, bank);
        for (uint32_t off = 0; off < per_bank && ok; off += CHUNK) {
            uint32_t n = per_bank - off < CHUNK ? per_bank - off : CHUNK;
            ok = source(buf, n, ctx);
            for (uint32_t i = 0; ok && i < n; i++) bus_write_ram((uint16_t)(0xA000 + off + i), buf[i]);
            done += n;
        }
    }
    reset_mapper(info->mapper);
    return ok;
}
