// Cartridge header parsing and ROM/RAM dumping, independent of the hardware.
// All bus access goes through bus.h, so the logic can be tested on a PC with
// a simulated cartridge (see test/).
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef enum {
    MAPPER_NONE,
    MAPPER_MBC1,
    MAPPER_MBC2,
    MAPPER_MBC3,
    MAPPER_MBC5,
    MAPPER_OTHER, // camera, HuC1, HuC3, MBC7, ...: best effort, MBC5 style
} mapper_t;

typedef struct {
    uint8_t header[0x50];   // raw bytes 0x0100-0x014F
    char title[17];
    uint8_t cart_type;      // 0x147
    uint8_t cgb_flag;       // 0x143
    mapper_t mapper;
    uint32_t rom_size;      // bytes
    uint32_t ram_size;      // bytes (MBC2: 512)
    bool has_battery;
    bool logo_ok;
    bool header_checksum_ok;
    uint16_t global_checksum; // value stored at 0x14E-0x14F
} cart_info_t;

// Callback that receives dumped data. Return false to abort.
typedef bool (*cart_sink_fn)(const uint8_t *data, size_t len, void *ctx);
// Callback that provides data to write. Must fill exactly len bytes and
// return true, or return false to abort.
typedef bool (*cart_source_fn)(uint8_t *data, size_t len, void *ctx);

extern const uint8_t cart_nintendo_logo[48];

void cart_read_header(cart_info_t *info);
const char *cart_mapper_name(mapper_t m);

// Dumps the whole ROM. *sum receives the Game Boy global checksum computed
// over the dump (all bytes except 0x14E/0x14F), compare with
// info->global_checksum.
bool cart_dump_rom(const cart_info_t *info, cart_sink_fn sink, void *ctx, uint16_t *sum);
bool cart_dump_ram(const cart_info_t *info, cart_sink_fn sink, void *ctx);
bool cart_write_ram(const cart_info_t *info, cart_source_fn source, void *ctx);
