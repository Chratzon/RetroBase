#pragma once

#include <stddef.h>
#include <stdint.h>

// Standard CRC-32 (IEEE 802.3, same as zlib/PNG). Start with crc = 0.
uint32_t crc32_update(uint32_t crc, const uint8_t *data, size_t len);
