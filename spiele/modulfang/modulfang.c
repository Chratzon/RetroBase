// Modulfang: kleines Fangspiel zum Ausprobieren der TV-App.
// Kommt mit Steuerkreuz und A aus, damit es sich nur mit der Fernbedienung spielen lässt.
#include <stdint.h>
#include "grafik.h"

#define REG(a) (*(volatile uint8_t*) (a))
#define P1 REG(0xFF00)
#define DIV REG(0xFF04)
#define IF REG(0xFF0F)
#define LCDC REG(0xFF40)
#define STAT REG(0xFF41)
#define VBK REG(0xFF4F)
#define IE REG(0xFFFF)
#define SRAM ((volatile uint8_t*) 0xA000)
#define VRAM ((volatile uint8_t*) 0x8000)
#define MAP ((volatile uint8_t*) 0x9800)

#define KEY_RIGHT 0x01
#define KEY_LEFT 0x02
#define KEY_UP 0x04
#define KEY_DOWN 0x08
#define KEY_A 0x10

#define RGB(r, g, b) ((uint16_t) ((r) >> 3 | ((g) >> 3) << 5 | ((b) >> 3) << 10))
#define DARK RGB(23, 19, 31)
#define SHADE RGB(52, 45, 68)
#define LIGHT RGB(251, 247, 242)
#define PINK RGB(255, 61, 127)
#define LIME RGB(212, 242, 90)
#define ORANGE RGB(255, 150, 60)
#define GOLD RGB(255, 214, 60)

enum { PAL_TEXT, PAL_PINK, PAL_LIME, PAL_GROUND };
enum { MODULE, GOLDEN, BOMB };

#define TILE_TITLE 64
#define TILE_GROUND (TILE_TITLE + 36)
#define TILE_SPRITES 128
#define ITEMS 5
#define DOCK_Y 118 // Oberkante, Bildschirmkoordinaten
#define DOCK_WIDTH 32
#define LIVES 3

static const uint16_t palBg[16] = {
	DARK, SHADE, SHADE, LIGHT,
	DARK, SHADE, SHADE, PINK,
	DARK, SHADE, SHADE, LIME,
	DARK, SHADE, RGB(74, 66, 94), LIME,
};
static const uint16_t palObj[16] = {
	0, DARK, PINK, LIGHT, // Modul
	0, DARK, GOLD, LIGHT, // goldenes Modul
	0, RGB(120, 60, 30), RGB(95, 85, 120), ORANGE, // Bombe
	0, RGB(60, 80, 30), LIME, DARK, // Dock
};

struct Item {
	uint8_t on, type, x;
	uint16_t y; // in 1/16 Bildpunkten, 0 = Oberkante des Bildschirms minus 16
};

__at(0xC000) uint8_t oam[160]; // wird bei jedem Bild kopiert

struct Item items[ITEMS];
uint8_t dockX, lives, level, keys, pressed, dash, dashDir, lastDir, shake;
uint8_t spawnTimer, lastX;
uint16_t score, record, seed;
uint8_t playing;

void waitFrame(void);
void main(void);

// ---------- Hilfen ----------

static uint8_t rnd(void) {
	uint8_t i;
	for (i = 0; i < 5; ++i) {
		seed = (seed & 1) ? (seed >> 1) ^ 0xB400 : seed >> 1;
	}
	return (uint8_t) seed;
}

static void readKeys(void) {
	uint8_t now;
	P1 = 0x20;
	now = P1;
	now = P1;
	now = ~now & 0x0F;
	P1 = 0x10;
	pressed = P1;
	pressed = P1;
	pressed = P1;
	pressed = P1;
	now |= (~pressed & 0x0F) << 4;
	P1 = 0x30;
	pressed = now & ~keys;
	keys = now;
}

static void frame(void) {
	waitFrame();
	readKeys();
}

static void screenOff(void) {
	if (LCDC & 0x80) { // bei ausgeschaltetem Bild käme waitFrame() nie zurück
		waitFrame();
		LCDC = 0;
	}
}

static void screenOn(void) {
	LCDC = 0x97; // Kacheln ab 8000, Figuren 8x16
}

static void copy(uint16_t to, const uint8_t* from, uint16_t n) {
	volatile uint8_t* p = (volatile uint8_t*) to;
	while (n--) {
		*p++ = *from++;
	}
}

static void clearMap(void) {
	uint16_t i;
	VBK = 1;
	for (i = 0; i < 1024; ++i) {
		MAP[i] = 0;
	}
	VBK = 0;
	for (i = 0; i < 1024; ++i) {
		MAP[i] = 0;
	}
	for (i = 0; i < 160; ++i) {
		oam[i] = 0;
	}
}

// Während der Bildschirm gezeichnet wird, nimmt der Bildspeicher nichts an. Darum vor jedem Zugriff kurz warten.
static void put(volatile uint8_t* p, uint8_t value) {
	while (STAT & 2) {
	}
	*p = value;
}

static void print(uint8_t x, uint8_t y, const char* s, uint8_t pal) {
	volatile uint8_t* p = MAP + ((uint16_t) y << 5) + x;
	while (*s) {
		VBK = 1;
		put(p, pal);
		VBK = 0;
		put(p++, *s++ - 32);
	}
}

static void printNumber(uint8_t x, uint8_t y, uint16_t n, uint8_t pal) {
	char s[4];
	s[0] = '0' + (uint8_t) (n / 100);
	n %= 100;
	s[1] = '0' + (uint8_t) (n / 10);
	s[2] = '0' + (uint8_t) (n % 10);
	s[3] = 0;
	print(x, y, s, pal);
}

static void sprite(uint8_t slot, uint8_t x, uint8_t y, uint8_t tile, uint8_t pal, uint8_t columns) {
	uint8_t* o = oam + (slot << 2);
	while (columns--) {
		*o++ = y;
		*o++ = x + 8;
		*o++ = tile;
		*o++ = pal;
		x += 8;
		tile += 2;
	}
}

// ---------- Ton ----------

static void soundCatch(uint8_t golden) {
	REG(0xFF10) = golden ? 0x25 : 0x15;
	REG(0xFF11) = 0x80;
	REG(0xFF12) = 0xA2;
	REG(0xFF13) = golden ? 0x40 : 0x00;
	REG(0xFF14) = 0x86;
}

static void soundLose(void) {
	REG(0xFF21) = 0xC3;
	REG(0xFF22) = 0x63;
	REG(0xFF23) = 0x80;
}

static void soundDash(void) {
	REG(0xFF10) = 0x00;
	REG(0xFF11) = 0x80;
	REG(0xFF12) = 0x51;
	REG(0xFF13) = 0x00;
	REG(0xFF14) = 0x85;
}

// ---------- Rekord auf dem Batteriespeicher ----------

static void loadRecord(void) {
	REG(0x0000) = 0x0A;
	record = SRAM[0] == 'M' && SRAM[1] == 'F' ? SRAM[2] | (uint16_t) SRAM[3] << 8 : 0;
	if (record > 999) {
		record = 0;
	}
	REG(0x0000) = 0;
}

static void saveRecord(void) {
	REG(0x0000) = 0x0A;
	SRAM[0] = 'M';
	SRAM[1] = 'F';
	SRAM[2] = (uint8_t) record;
	SRAM[3] = record >> 8;
	REG(0x0000) = 0;
}

// ---------- Startbild ----------

static void drawLevel(void) {
	print(4, 9, level == 0 ? "> LEICHT" : "  LEICHT", level == 0 ? PAL_LIME : PAL_TEXT);
	print(4, 10, level == 1 ? "> NORMAL" : "  NORMAL", level == 1 ? PAL_LIME : PAL_TEXT);
	print(4, 11, level == 2 ? "> SCHNELL" : "  SCHNELL", level == 2 ? PAL_LIME : PAL_TEXT);
}

static void title(void) {
	uint8_t i, y = 0;
	screenOff();
	clearMap();
	for (i = 0; i < 9; ++i) {
		volatile uint8_t* p = MAP + 2 * 32 + 1 + (i << 1);
		uint8_t t = TILE_TITLE + (i << 2);
		VBK = 1;
		p[0] = p[1] = p[32] = p[33] = i < 5 ? PAL_PINK : PAL_LIME;
		VBK = 0;
		p[0] = t;
		p[1] = t + 1;
		p[32] = t + 2;
		p[33] = t + 3;
	}
	print(5, 7, "REKORD", PAL_TEXT);
	printNumber(12, 7, record, PAL_LIME);
	drawLevel();
	print(1, 13, "RING:  BEWEGEN", PAL_TEXT);
	print(1, 14, "MITTE: SPRINT", PAL_TEXT);
	print(1, 16, "START MIT DER MITTE", PAL_PINK);
	screenOn();
	do {
		frame();
		++y;
		sprite(0, 72, 51 + ((y & 32) ? (y & 31) >> 3 : 3 - ((y & 31) >> 3)), TILE_SPRITES, 0, 2);
		if ((pressed & KEY_UP) && level) {
			--level;
			drawLevel();
			soundDash();
		}
		if ((pressed & KEY_DOWN) && level < 2) {
			++level;
			drawLevel();
			soundDash();
		}
	} while (!(pressed & KEY_A));
	seed = ((uint16_t) DIV << 8 | y) | 1;
	soundCatch(1);
}

// ---------- Spiel ----------

static void drawStatus(void) {
	uint8_t i;
	printNumber(1, 1, score, PAL_LIME);
	for (i = 0; i < LIVES; ++i) {
		print(16 + i, 1, i < lives ? "*" : "-", PAL_PINK);
	}
}

static void spawn(void) {
	uint8_t i, r;
	int16_t x;
	for (i = 0; i < ITEMS && items[i].on; ++i) {
	}
	if (i == ITEMS) {
		return;
	}
	r = rnd() & 15;
	items[i].type = r == 0 ? GOLDEN : r < 4 && score >= 5 ? BOMB : MODULE;
	// Nie weiter als 63 Punkte vom letzten Teil entfernt, sonst wäre es nicht zu schaffen
	x = (int16_t) lastX + (rnd() & 127) - 64;
	if (x < 0) {
		x = 0;
	}
	if (x > 144) {
		x = 144;
	}
	if (items[i].type != BOMB) {
		lastX = (uint8_t) x;
	}
	items[i].x = (uint8_t) x;
	items[i].y = 0;
	items[i].on = 1;
}

static void loseLife(void) {
	--lives;
	shake = 12;
	soundLose();
}

static void moveDock(void) {
	uint8_t step = 0, dir = 0;
	if (keys & KEY_LEFT) {
		dir = lastDir = KEY_LEFT;
	} else if (keys & KEY_RIGHT) {
		dir = lastDir = KEY_RIGHT;
	}
	if (dir) {
		step = 2;
	}
	if ((pressed & KEY_A) && !dash) {
		dash = 8;
		dashDir = lastDir;
		soundDash();
	}
	if (dash) {
		--dash;
		dir = dashDir;
		step = 5;
	}
	if (dir == KEY_LEFT) {
		dockX = dockX > step ? dockX - step : 0;
	} else if (dir == KEY_RIGHT) {
		dockX += step;
		if (dockX > 160 - DOCK_WIDTH) {
			dockX = (uint8_t) (160 - DOCK_WIDTH);
		}
	}
}

static uint8_t moveItems(uint8_t speed) {
	uint8_t i, y, changed = 0;
	for (i = 0; i < ITEMS; ++i) {
		struct Item* it = &items[i];
		if (!it->on) {
			sprite(4 + (i << 1), 0, 0, 0, 0, 2);
			continue;
		}
		it->y += speed;
		y = (uint8_t) (it->y >> 4);
		// y zählt ab 16 Punkten über dem Bildschirm, genau wie die Sprite-Koordinaten
		if (y >= DOCK_Y + 4 && y < DOCK_Y + 14 && it->x + 12 > dockX && it->x + 4 < dockX + DOCK_WIDTH) {
			it->on = 0;
			changed = 1;
			if (it->type == BOMB) {
				loseLife();
			} else {
				score += it->type == GOLDEN ? 5 : 1;
				if (score > 999) {
					score = 999;
				}
				soundCatch(it->type == GOLDEN);
			}
		} else if (y >= 140) {
			it->on = 0;
			if (it->type != BOMB) {
				changed = 1;
				loseLife();
			}
		}
		if (it->on) {
			sprite(4 + (i << 1), it->x, y, TILE_SPRITES + (it->type == BOMB ? 4 : 0), it->type, 2);
		} else {
			sprite(4 + (i << 1), 0, 0, 0, 0, 2);
		}
		if (!lives) {
			return 1;
		}
	}
	return changed;
}

static void play(void) {
	uint8_t i, speed, gap, hurry;
	screenOff();
	clearMap();
	VBK = 1;
	for (i = 0; i < 20; ++i) {
		MAP[16 * 32 + i] = PAL_GROUND;
		MAP[17 * 32 + i] = PAL_GROUND;
	}
	VBK = 0;
	for (i = 0; i < 20; ++i) {
		MAP[16 * 32 + i] = TILE_GROUND;
		MAP[17 * 32 + i] = TILE_GROUND;
	}
	for (i = 0; i < ITEMS; ++i) {
		items[i].on = 0;
	}
	score = 0;
	lives = LIVES;
	dockX = 64;
	lastX = 72;
	lastDir = KEY_RIGHT;
	dash = shake = 0;
	spawnTimer = 30;
	drawStatus();
	screenOn();
	playing = 1;
	while (lives) {
		frame();
		REG(0xFF43) = shake & 2; // kurz wackeln, wenn etwas schiefgeht
		if (shake) {
			--shake;
		}
		hurry = score > 60 ? 30 : (uint8_t) score >> 1;
		speed = 10 + level * 5 + (hurry >> 1) + (hurry >> 2);
		gap = 95 - level * 18 - hurry;
		moveDock();
		if (!--spawnTimer) {
			spawn();
			spawnTimer = gap;
		}
		i = moveItems(speed);
		sprite(0, dockX, DOCK_Y + 10, (uint8_t) (TILE_SPRITES + 8), 3, 4);
		if (i) {
			waitFrame();
			drawStatus();
		}
	}
	playing = 0;
	REG(0xFF43) = 0;
}

static void gameOver(void) {
	uint8_t i;
	for (i = 0; i < 40; ++i) {
		frame();
	}
	screenOff();
	clearMap();
	print(6, 4, "VORBEI!", PAL_PINK);
	print(5, 7, "PUNKTE", PAL_TEXT);
	printNumber(12, 7, score, PAL_LIME);
	if (score > record) {
		record = score;
		saveRecord();
		print(3, 10, "NEUER REKORD!", PAL_LIME);
	} else {
		print(5, 9, "REKORD", PAL_TEXT);
		printNumber(12, 9, record, PAL_TEXT);
	}
	print(0, 14, "WEITER MIT DER MITTE", PAL_TEXT);
	screenOn();
	do {
		frame();
	} while (!(pressed & KEY_A));
}

void main(void) {
	uint8_t i;
	IF = 0;
	IE = 1;
	__asm__("ei");
	screenOff();
	VBK = 0;
	copy(0x8000, tilesFont, sizeof(tilesFont));
	copy(0x8000 + TILE_TITLE * 16, tilesTitle, sizeof(tilesTitle));
	copy(0x8000 + TILE_SPRITES * 16, tilesSprites, sizeof(tilesSprites));
	REG(0xFF68) = 0x80;
	REG(0xFF6A) = 0x80;
	for (i = 0; i < 16; ++i) {
		REG(0xFF69) = (uint8_t) palBg[i];
		REG(0xFF69) = palBg[i] >> 8;
		REG(0xFF6B) = (uint8_t) palObj[i];
		REG(0xFF6B) = palObj[i] >> 8;
	}
	REG(0xFF42) = 0;
	REG(0xFF43) = 0;
	REG(0xFF26) = 0x80;
	REG(0xFF24) = 0x55;
	REG(0xFF25) = 0xFF;
	level = 0;
	loadRecord();
	while (1) {
		title();
		play();
		gameOver();
	}
}
