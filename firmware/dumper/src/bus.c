#include "bus.h"

#include "hardware/gpio.h"
#include "pico/platform.h"

#define PIN_SER   0
#define PIN_SRCLK 1
#define PIN_RCLK  2
#define PIN_D0    3
#define PIN_RD    11
#define PIN_WR    12
#define PIN_CS    13
#define PIN_AHI   14 // A8..A15 on GP14..GP21

#define MASK_DATA (0xFFu << PIN_D0)
#define MASK_AHI  (0xFFu << PIN_AHI)

// Timing. The 74HC595 runs at 3.3 V in the breadboard build, where it needs
// roughly 25 ns clock pulses. Cartridge ROMs and SRAMs need up to ~200 ns
// access time. The values below are generous; the original console uses a
// ~1 MHz bus, so we are still far faster than the original hardware.
#define SHIFT_CYCLES  6    // ~40 ns at 150 MHz
#define ACCESS_CYCLES 60   // ~400 ns
#define WRITE_CYCLES  60

static inline void wait_cycles(uint32_t n) { busy_wait_at_least_cycles(n); }

static void out_pin(uint pin, bool value) {
    gpio_init(pin);
    gpio_put(pin, value);
    gpio_set_dir(pin, GPIO_OUT);
}

void bus_init(void) {
    // Control lines first, all inactive (high), so the cartridge never sees
    // a spurious write while we set things up.
    out_pin(PIN_WR, 1);
    out_pin(PIN_RD, 1);
    out_pin(PIN_CS, 1);
    out_pin(PIN_SER, 0);
    out_pin(PIN_SRCLK, 0);
    out_pin(PIN_RCLK, 0);
    for (uint i = 0; i < 8; i++) {
        out_pin(PIN_AHI + i, 0);
        gpio_init(PIN_D0 + i);
        gpio_set_dir(PIN_D0 + i, GPIO_IN);
        // No pull resistors: the cartridge drives the bus at 5 V, and the
        // RP2350 pull-downs are affected by erratum RP2350-E9.
        gpio_disable_pulls(PIN_D0 + i);
    }
}

static void set_address(uint16_t addr) {
    for (int bit = 15; bit >= 0; bit--) {
        gpio_put(PIN_SER, (addr >> bit) & 1);
        wait_cycles(SHIFT_CYCLES);
        gpio_put(PIN_SRCLK, 1);
        wait_cycles(SHIFT_CYCLES);
        gpio_put(PIN_SRCLK, 0);
    }
    gpio_put(PIN_RCLK, 1);
    wait_cycles(SHIFT_CYCLES);
    gpio_put(PIN_RCLK, 0);
    gpio_put_masked(MASK_AHI, (uint32_t)(addr >> 8) << PIN_AHI);
}

static inline void data_input(void) { gpio_set_dir_in_masked(MASK_DATA); }

static inline void data_output(uint8_t value) {
    gpio_put_masked(MASK_DATA, (uint32_t)value << PIN_D0);
    gpio_set_dir_out_masked(MASK_DATA);
}

static uint8_t read_cycle(uint16_t addr) {
    set_address(addr);
    gpio_put(PIN_RD, 0);
    wait_cycles(ACCESS_CYCLES);
    uint8_t v = (uint8_t)((gpio_get_all() & MASK_DATA) >> PIN_D0);
    gpio_put(PIN_RD, 1);
    return v;
}

static void write_cycle(uint16_t addr, uint8_t value) {
    set_address(addr);
    data_output(value);
    wait_cycles(SHIFT_CYCLES);
    gpio_put(PIN_WR, 0);
    wait_cycles(WRITE_CYCLES);
    gpio_put(PIN_WR, 1);
    wait_cycles(SHIFT_CYCLES);
    data_input();
}

uint8_t bus_read_rom(uint16_t addr) { return read_cycle(addr); }

void bus_write_rom(uint16_t addr, uint8_t value) { write_cycle(addr, value); }

uint8_t bus_read_ram(uint16_t addr) {
    gpio_put(PIN_CS, 0);
    uint8_t v = read_cycle(addr);
    gpio_put(PIN_CS, 1);
    return v;
}

void bus_write_ram(uint16_t addr, uint8_t value) {
    // Address must be stable before /CS goes low, otherwise a glitch could
    // hit a neighbouring save byte.
    set_address(addr);
    gpio_put(PIN_CS, 0);
    write_cycle(addr, value);
    gpio_put(PIN_CS, 1);
}

void bus_hold(uint16_t addr, bool rd_low, bool cs_low) {
    bus_idle();
    set_address(addr);
    gpio_put(PIN_CS, !cs_low);
    gpio_put(PIN_RD, !rd_low);
}

void bus_data_pullups(bool on) {
    for (uint i = 0; i < 8; i++) {
        if (on) gpio_pull_up(PIN_D0 + i);
        else gpio_disable_pulls(PIN_D0 + i);
    }
}

uint8_t bus_peek_data(void) { return (uint8_t)((gpio_get_all() & MASK_DATA) >> PIN_D0); }

void bus_idle(void) {
    data_input();
    gpio_put(PIN_WR, 1);
    gpio_put(PIN_RD, 1);
    gpio_put(PIN_CS, 1);
}
