// Low-level access to the Game Boy cartridge bus.
//
// Pin map (see Platinenplan, identical for breadboard test and final board):
//   GP0  SER     shift register serial data
//   GP1  SRCLK   shift clock
//   GP2  RCLK    latch clock
//   GP3..GP10    D0..D7
//   GP11 /RD   GP12 /WR   GP13 /CS
//   GP14..GP21   A8..A15 directly (breadboard test with one 74HC595 only)
//
// Address output works for both builds without a switch: all 16 address
// bits are shifted out MSB first (A15 first). With two chained 595s, A0-A7
// end up in U1 and A8-A15 in U2. With a single 595, only the last 8 bits
// (A7..A0) stay in the register, and A8-A15 come from GP14-GP21, which are
// always driven too (on the final board they are simply unconnected).
#pragma once

#include <stdbool.h>
#include <stdint.h>

void bus_init(void);

// Read one byte from ROM space (0x0000-0x7FFF), /CS high.
uint8_t bus_read_rom(uint16_t addr);
// Write one byte to a mapper register (0x0000-0x7FFF), /CS high.
void bus_write_rom(uint16_t addr, uint8_t value);
// Read/write cartridge RAM (0xA000-0xBFFF), /CS low.
uint8_t bus_read_ram(uint16_t addr);
void bus_write_ram(uint16_t addr, uint8_t value);

// Diagnostics: put a fixed address on the bus and keep it there, optionally
// with /RD and/or /CS held low, so lines can be checked with a multimeter.
void bus_hold(uint16_t addr, bool rd_low, bool cs_low);
// Diagnostics: enable/disable weak pull-ups on D0-D7 to tell an undriven
// (floating) data bus from a cartridge that really answers.
void bus_data_pullups(bool on);
// Read D0-D7 as they are right now, without any bus cycle.
uint8_t bus_peek_data(void);

// Put the bus into a safe idle state (all control lines high, data input).
void bus_idle(void);
