#pragma once

#include <stdint.h>

// Vendor request codes announced in the BOS descriptor.
enum {
    USB_VENDOR_REQUEST_WEBUSB = 1,
    USB_VENDOR_REQUEST_MICROSOFT = 2,
};

extern const uint8_t usb_ms_os_20_desc[];
