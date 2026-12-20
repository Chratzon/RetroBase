#include <string.h>

#include "pico/unique_id.h"
#include "tusb.h"
#include "usb_descriptors.h"

// Raspberry Pi vendor ID with the PID the pico-sdk uses for its own USB
// serial port, so no extra driver is needed anywhere.
#define USB_VID 0x2E8A
#define USB_PID 0x000A

// Two ways in: a CDC serial port (Web Serial, terminals) and a vendor
// interface for WebUSB. On Android, apps such as serial terminals can grab
// the CDC port; the vendor interface has no driver, so Chrome can always
// claim it.
enum { ITF_CDC = 0, ITF_CDC_DATA, ITF_VENDOR, ITF_COUNT };

#define EP_CDC_NOTIF 0x81
#define EP_CDC_OUT   0x02
#define EP_CDC_IN    0x82
#define EP_VENDOR_OUT 0x03
#define EP_VENDOR_IN  0x83

static const tusb_desc_device_t device_desc = {
    .bLength = sizeof(tusb_desc_device_t),
    .bDescriptorType = TUSB_DESC_DEVICE,
    .bcdUSB = 0x0210, // 2.1: has a BOS descriptor (WebUSB)
    .bDeviceClass = TUSB_CLASS_MISC,
    .bDeviceSubClass = MISC_SUBCLASS_COMMON,
    .bDeviceProtocol = MISC_PROTOCOL_IAD,
    .bMaxPacketSize0 = CFG_TUD_ENDPOINT0_SIZE,
    .idVendor = USB_VID,
    .idProduct = USB_PID,
    .bcdDevice = 0x0110,
    .iManufacturer = 1,
    .iProduct = 2,
    .iSerialNumber = 3,
    .bNumConfigurations = 1,
};

uint8_t const *tud_descriptor_device_cb(void) { return (uint8_t const *)&device_desc; }

#define CONFIG_TOTAL_LEN (TUD_CONFIG_DESC_LEN + TUD_CDC_DESC_LEN + TUD_VENDOR_DESC_LEN)

static const uint8_t config_desc[] = {
    TUD_CONFIG_DESCRIPTOR(1, ITF_COUNT, 0, CONFIG_TOTAL_LEN, 0, 250), // 500 mA for the cartridge
    TUD_CDC_DESCRIPTOR(ITF_CDC, 4, EP_CDC_NOTIF, 8, EP_CDC_OUT, EP_CDC_IN, 64),
    TUD_VENDOR_DESCRIPTOR(ITF_VENDOR, 5, EP_VENDOR_OUT, EP_VENDOR_IN, 64),
};

// ------------------------------------------------------------ BOS / WebUSB

#define BOS_TOTAL_LEN (TUD_BOS_DESC_LEN + TUD_BOS_WEBUSB_DESC_LEN + TUD_BOS_MICROSOFT_OS_DESC_LEN)
#define MS_OS_20_DESC_LEN 0xB2

static const uint8_t bos_desc[] = {
    TUD_BOS_DESCRIPTOR(BOS_TOTAL_LEN, 2),
    TUD_BOS_WEBUSB_DESCRIPTOR(USB_VENDOR_REQUEST_WEBUSB, 0), // no landing page
    TUD_BOS_MS_OS_20_DESCRIPTOR(MS_OS_20_DESC_LEN, USB_VENDOR_REQUEST_MICROSOFT),
};

uint8_t const *tud_descriptor_bos_cb(void) { return bos_desc; }

// Tells Windows to use WinUSB for the vendor interface, so Chrome can open it
// there too without installing a driver.
const uint8_t usb_ms_os_20_desc[] = {
    U16_TO_U8S_LE(0x000A), U16_TO_U8S_LE(MS_OS_20_SET_HEADER_DESCRIPTOR), U32_TO_U8S_LE(0x06030000),
    U16_TO_U8S_LE(MS_OS_20_DESC_LEN),
    U16_TO_U8S_LE(0x0008), U16_TO_U8S_LE(MS_OS_20_SUBSET_HEADER_CONFIGURATION), 0, 0,
    U16_TO_U8S_LE(MS_OS_20_DESC_LEN - 0x0A),
    U16_TO_U8S_LE(0x0008), U16_TO_U8S_LE(MS_OS_20_SUBSET_HEADER_FUNCTION), ITF_VENDOR, 0,
    U16_TO_U8S_LE(MS_OS_20_DESC_LEN - 0x0A - 0x08),
    U16_TO_U8S_LE(0x0014), U16_TO_U8S_LE(MS_OS_20_FEATURE_COMPATBLE_ID), 'W', 'I', 'N', 'U', 'S', 'B', 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    U16_TO_U8S_LE(MS_OS_20_DESC_LEN - 0x0A - 0x08 - 0x08 - 0x14), U16_TO_U8S_LE(MS_OS_20_FEATURE_REG_PROPERTY),
    U16_TO_U8S_LE(0x0007), U16_TO_U8S_LE(0x002A),
    'D', 0, 'e', 0, 'v', 0, 'i', 0, 'c', 0, 'e', 0, 'I', 0, 'n', 0, 't', 0, 'e', 0, 'r', 0, 'f', 0, 'a', 0, 'c', 0,
    'e', 0, 'G', 0, 'U', 0, 'I', 0, 'D', 0, 's', 0, 0, 0,
    U16_TO_U8S_LE(0x0050),
    // {6C1A3E52-8B3F-4E0A-9A57-52E7B0A4D1C3}
    '{', 0, '6', 0, 'C', 0, '1', 0, 'A', 0, '3', 0, 'E', 0, '5', 0, '2', 0, '-', 0, '8', 0, 'B', 0, '3', 0, 'F', 0,
    '-', 0, '4', 0, 'E', 0, '0', 0, 'A', 0, '-', 0, '9', 0, 'A', 0, '5', 0, '7', 0, '-', 0, '5', 0, '2', 0, 'E', 0,
    '7', 0, 'B', 0, '0', 0, 'A', 0, '4', 0, 'D', 0, '1', 0, 'C', 0, '3', 0, '}', 0, 0, 0, 0, 0,
};

TU_VERIFY_STATIC(sizeof(usb_ms_os_20_desc) == MS_OS_20_DESC_LEN, "MS OS 2.0 descriptor size");

uint8_t const *tud_descriptor_configuration_cb(uint8_t index) {
    (void)index;
    return config_desc;
}

static const char *const strings[] = {
    NULL,                       // 0: language, handled below
    "RetroBase",                // 1: manufacturer
    "RetroBase Modul-Leser",    // 2: product
    NULL,                       // 3: serial, from the flash chip ID
    "RetroBase Modul-Leser",    // 4: CDC interface
    "RetroBase WebUSB",         // 5: vendor interface
};

static uint16_t desc_str[33];

uint16_t const *tud_descriptor_string_cb(uint8_t index, uint16_t langid) {
    (void)langid;
    char serial[2 * PICO_UNIQUE_BOARD_ID_SIZE_BYTES + 1];
    const char *s;
    uint8_t len;

    if (index == 0) {
        desc_str[1] = 0x0409; // English
        len = 1;
    } else {
        if (index >= sizeof(strings) / sizeof(strings[0])) return NULL;
        if (index == 3) {
            pico_get_unique_board_id_string(serial, sizeof(serial));
            s = serial;
        } else {
            s = strings[index];
        }
        len = (uint8_t)strlen(s);
        if (len > 32) len = 32;
        for (uint8_t i = 0; i < len; i++) desc_str[1 + i] = (uint8_t)s[i];
    }
    desc_str[0] = (uint16_t)((TUSB_DESC_STRING << 8) | (2 * len + 2));
    return desc_str;
}
