// Dumps simulated MBC1/2/3/5 cartridges through cart.c and checks the result.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cart.h"
#include "crc32.h"
#include "sim_bus.h"

static uint8_t *out;
static uint32_t out_len;
static int failures;

#define CHECK(cond, ...) do { if (!(cond)) { printf("  FAIL: " __VA_ARGS__); printf("\n"); failures++; } } while (0)

static bool sink(const uint8_t *d, size_t n, void *ctx) {
    memcpy(out + out_len, d, n);
    out_len += (uint32_t)n;
    return true;
}

static const uint8_t *src;
static bool source(uint8_t *d, size_t n, void *ctx) {
    memcpy(d, src, n);
    src += n;
    return true;
}

static uint8_t rom_code(uint32_t size) { uint8_t c = 0; while ((0x8000u << c) < size) c++; return c; }
static uint8_t ram_code(uint32_t size) {
    switch (size) { case 0: return 0; case 2048: return 1; case 8192: return 2; case 32768: return 3; case 131072: return 4; case 65536: return 5; }
    return 0;
}

static void make_rom(uint8_t *rom, uint32_t size, uint8_t type, uint32_t ram, const char *title) {
    for (uint32_t i = 0; i < size; i++) rom[i] = (uint8_t)((i * 2654435761u) >> 24) ^ (uint8_t)(i / 0x4000);
    memcpy(&rom[0x104], cart_nintendo_logo, 48);
    memset(&rom[0x134], 0, 16);
    memcpy(&rom[0x134], title, strlen(title));
    rom[0x143] = 0; rom[0x147] = type; rom[0x148] = rom_code(size); rom[0x149] = ram_code(ram);
    uint8_t x = 0;
    for (int a = 0x134; a <= 0x14C; a++) x = (uint8_t)(x - rom[a] - 1);
    rom[0x14D] = x;
    uint16_t s = 0;
    for (uint32_t i = 0; i < size; i++) if (i != 0x14E && i != 0x14F) s = (uint16_t)(s + rom[i]);
    rom[0x14E] = (uint8_t)(s >> 8); rom[0x14F] = (uint8_t)s;
}

static void run(const char *name, mapper_t m, uint8_t type, uint32_t rom_size, uint32_t ram_size) {
    printf("%s: ROM %u KB, RAM %u B\n", name, rom_size / 1024, ram_size);
    memset(&sim, 0, sizeof(sim));
    sim.mapper = m;
    sim.rom = malloc(rom_size); sim.rom_size = rom_size;
    sim.ram_size = m == MAPPER_MBC2 ? 512 : ram_size;
    sim.ram = calloc(1, sim.ram_size ? sim.ram_size : 1);
    for (uint32_t i = 0; i < sim.ram_size; i++) sim.ram[i] = (uint8_t)(i * 7 + 3) & (m == MAPPER_MBC2 ? 0x0F : 0xFF);
    make_rom(sim.rom, rom_size, type, ram_size, "TESTGAME");
    out = malloc(rom_size > 131072 ? rom_size : 131072);

    cart_info_t info;
    cart_read_header(&info);
    CHECK(info.logo_ok, "logo");
    CHECK(info.header_checksum_ok, "header checksum");
    CHECK(strcmp(info.title, "TESTGAME") == 0, "title '%s'", info.title);
    CHECK(info.mapper == m, "mapper %d", info.mapper);
    CHECK(info.rom_size == rom_size, "rom size %u", info.rom_size);
    CHECK(info.ram_size == sim.ram_size, "ram size %u", info.ram_size);

    uint16_t sum;
    out_len = 0;
    CHECK(cart_dump_rom(&info, sink, NULL, &sum), "dump rom");
    CHECK(out_len == rom_size && memcmp(out, sim.rom, rom_size) == 0, "rom content");
    CHECK(sum == info.global_checksum, "global checksum");
    CHECK(sim.bad_writes == 0, "writes to ROM-only cart");
    CHECK(!sim.ram_on, "RAM left enabled");

    if (sim.ram_size) {
        out_len = 0;
        CHECK(cart_dump_ram(&info, sink, NULL), "dump ram");
        bool same = out_len == sim.ram_size;
        for (uint32_t i = 0; same && i < out_len; i++)
            same = m == MAPPER_MBC2 ? (out[i] & 0x0F) == sim.ram[i] && (out[i] & 0xF0) == 0xF0 : out[i] == sim.ram[i];
        CHECK(same, "ram content");
        CHECK(!sim.ram_on, "RAM left enabled after dump");

        uint8_t *nw = malloc(sim.ram_size);
        for (uint32_t i = 0; i < sim.ram_size; i++) nw[i] = (uint8_t)(i * 13 + 1) & (m == MAPPER_MBC2 ? 0x0F : 0xFF);
        src = nw;
        CHECK(cart_write_ram(&info, source, NULL), "write ram");
        CHECK(memcmp(nw, sim.ram, sim.ram_size) == 0, "ram after write");
        CHECK(sim.bad_writes == 0, "bad ram writes");
        CHECK(!sim.ram_on, "RAM left enabled after write");
        free(nw);
    }
    free(sim.rom); free(sim.ram); free(out);
}

int main(void) {
    CHECK(crc32_update(0, (const uint8_t *)"123456789", 9) == 0xCBF43926u, "crc32");
    run("ROM only", MAPPER_NONE, 0x00, 32768, 0);
    run("MBC1 small", MAPPER_MBC1, 0x03, 256 * 1024, 8192);
    run("MBC1 large", MAPPER_MBC1, 0x01, 2 * 1024 * 1024, 0);
    run("MBC1 32K RAM", MAPPER_MBC1, 0x03, 512 * 1024, 32768);
    run("MBC2", MAPPER_MBC2, 0x06, 256 * 1024, 0);
    run("MBC3 (Pokemon-like)", MAPPER_MBC3, 0x13, 1024 * 1024, 32768);
    run("MBC3 2MB", MAPPER_MBC3, 0x10, 2 * 1024 * 1024, 32768);
    run("MBC5 8MB", MAPPER_MBC5, 0x1B, 8 * 1024 * 1024, 131072);
    run("MBC5 small", MAPPER_MBC5, 0x19, 64 * 1024, 0);
    printf(failures ? "%d FAILURES\n" : "ALL TESTS PASSED\n", failures);
    return failures != 0;
}
