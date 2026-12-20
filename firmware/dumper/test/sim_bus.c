// Simulated cartridge implementing bus.h, for testing cart.c on a PC.
#include "sim_bus.h"

#include <string.h>

sim_cart_t sim;

void bus_init(void) {}
void bus_idle(void) {}

static uint32_t rom_offset(uint16_t addr) {
    uint32_t bank;
    switch (sim.mapper) {
    case MAPPER_NONE: return addr;
    case MAPPER_MBC1:
        if (addr < 0x4000) bank = sim.mode ? (uint32_t)(sim.reg2 << 5) : 0;
        else { bank = sim.reg1 ? sim.reg1 : 1; bank |= (uint32_t)sim.reg2 << 5; }
        break;
    case MAPPER_MBC2:
        bank = addr < 0x4000 ? 0 : (sim.reg1 ? sim.reg1 : 1);
        break;
    case MAPPER_MBC3:
        bank = addr < 0x4000 ? 0 : (sim.reg1 ? sim.reg1 : 1);
        break;
    default:
        bank = addr < 0x4000 ? 0 : (sim.reg1 | ((uint32_t)sim.reg9 << 8));
        break;
    }
    return ((bank * 0x4000) + (addr & 0x3FFF)) % sim.rom_size;
}

uint8_t bus_read_rom(uint16_t addr) {
    sim.reads++;
    if (addr >= 0x8000) return 0xFF;
    return sim.rom[rom_offset(addr)];
}

void bus_write_rom(uint16_t addr, uint8_t v) {
    sim.writes++;
    switch (sim.mapper) {
    case MAPPER_NONE: sim.bad_writes++; break;
    case MAPPER_MBC1:
        if (addr < 0x2000) sim.ram_on = (v & 0x0F) == 0x0A;
        else if (addr < 0x4000) sim.reg1 = v & 0x1F;
        else if (addr < 0x6000) sim.reg2 = v & 3;
        else if (addr < 0x8000) sim.mode = v & 1;
        break;
    case MAPPER_MBC2:
        if (addr < 0x4000) {
            if (addr & 0x100) sim.reg1 = v & 0x0F;
            else sim.ram_on = (v & 0x0F) == 0x0A;
        }
        break;
    case MAPPER_MBC3:
        if (addr < 0x2000) sim.ram_on = (v & 0x0F) == 0x0A;
        else if (addr < 0x4000) sim.reg1 = v & 0x7F;
        else if (addr < 0x6000) sim.reg2 = v;
        break;
    default: // MBC5
        if (addr < 0x2000) sim.ram_on = (v & 0x0F) == 0x0A;
        else if (addr < 0x3000) sim.reg1 = v;
        else if (addr < 0x4000) sim.reg9 = v & 1;
        else if (addr < 0x6000) sim.reg2 = v & 0x0F;
        break;
    }
}

static int ram_offset(uint16_t addr) {
    if (!sim.ram_on || addr < 0xA000 || addr >= 0xC000 || sim.ram_size == 0) return -1;
    uint32_t bank = 0;
    if (sim.mapper == MAPPER_MBC2) return (addr - 0xA000) & 0x1FF;
    if (sim.mapper == MAPPER_MBC1) bank = sim.mode ? sim.reg2 : 0;
    else if (sim.mapper != MAPPER_NONE) bank = sim.reg2;
    uint32_t off = bank * 0x2000 + (addr - 0xA000);
    return (int)(off % sim.ram_size);
}

uint8_t bus_read_ram(uint16_t addr) {
    int o = ram_offset(addr);
    if (o < 0) return 0xFF;
    uint8_t v = sim.ram[o];
    return sim.mapper == MAPPER_MBC2 ? (uint8_t)((v & 0x0F) | 0xA0) : v; // junk upper nibble
}

void bus_write_ram(uint16_t addr, uint8_t v) {
    int o = ram_offset(addr);
    if (o < 0) { sim.bad_writes++; return; }
    sim.ram[o] = sim.mapper == MAPPER_MBC2 ? (v & 0x0F) : v;
}
