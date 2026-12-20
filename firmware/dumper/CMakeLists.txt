# RetroBase Modul-Leser: Pico 2 firmware that reads Game Boy cartridges.
#
# Build (needs arm-none-eabi-gcc, cmake and pico-sdk >= 2.1):
#   cmake -S . -B build -DPICO_SDK_PATH=/path/to/pico-sdk
#   cmake --build build
# Result: build/retrobase_dumper.uf2
#
# Host-side tests of the cartridge logic (no Pico needed): make -C test
cmake_minimum_required(VERSION 3.13)

set(PICO_BOARD pico2 CACHE STRING "Board")
set(PICO_PLATFORM rp2350-arm-s CACHE STRING "Platform")

include(pico_sdk_import.cmake)

project(retrobase_dumper C CXX ASM)
set(CMAKE_C_STANDARD 11)

pico_sdk_init()

add_executable(retrobase_dumper
    src/main.c
    src/bus.c
    src/cart.c
    src/crc32.c
    src/usb_descriptors.c
)

target_include_directories(retrobase_dumper PRIVATE src)
target_compile_options(retrobase_dumper PRIVATE -Wall -Wextra -Wno-unused-parameter)

target_link_libraries(retrobase_dumper PRIVATE
    pico_stdlib
    pico_unique_id
    pico_bootrom
    hardware_gpio
    tinyusb_device
)

pico_set_program_name(retrobase_dumper "RetroBase Modul-Leser")
pico_add_extra_outputs(retrobase_dumper)
