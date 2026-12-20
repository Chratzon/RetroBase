#pragma once
#include <stdint.h>
#include "bus.h"
#include "cart.h"

typedef struct {
    mapper_t mapper;
    uint8_t *rom; uint32_t rom_size;
    uint8_t *ram; uint32_t ram_size;
    uint8_t reg1, reg2, reg9, mode, ram_on;
    unsigned long reads, writes, bad_writes;
} sim_cart_t;

extern sim_cart_t sim;
