// Spielt Modulfang mit dem Emulator-Kern der TV-App durch: pruefen <spiel.gb> <spiel.noi> <stand.sav> <bilder-praefix>
// Gesteuert wird nur mit den Tasten, die auch die Fernbedienung hat.
#include "../../android/tv/src/main/cpp/engine.c"

#include <mgba/internal/gb/gb.h>
#include <stdio.h>

#define CHECK(c) do { if (!(c)) { printf("FEHLER Zeile %d: %s\n", __LINE__, #c); exit(1); } } while (0)

static struct Engine* s_e;
static const char* s_noi;
static const char* s_prefix;
static int s_peak;

static unsigned addr(const char* name) {
	char line[200], n[100];
	unsigned a, found = 0;
	FILE* f = fopen(s_noi, "r");
	CHECK(f);
	while (fgets(line, sizeof(line), f)) {
		if (sscanf(line, "DEF %99s 0x%x", n, &a) == 2 && !strcmp(n, name)) {
			found = a;
		}
	}
	fclose(f);
	CHECK(found);
	return found;
}

static int rd(unsigned a) {
	return s_e->core->busRead8(s_e->core, a);
}

static void run(int frames, uint32_t keys) {
	int16_t audio[4096];
	while (frames--) {
		engineRunFrame(s_e, keys);
		int n = engineReadAudio(s_e, audio, 2048);
		for (int i = 0; i < n; ++i) {
			if (abs(audio[i * 2]) > s_peak) {
				s_peak = abs(audio[i * 2]);
			}
		}
	}
}

static void shot(const char* name) {
	char path[300];
	snprintf(path, sizeof(path), "%s%s.ppm", s_prefix, name);
	FILE* f = fopen(path, "wb");
	CHECK(f);
	fprintf(f, "P6 160 144 255\n");
	for (int i = 0; i < 160 * 144; ++i) {
		fwrite(&enginePixels(s_e)[i], 1, 3, f);
	}
	fclose(f);
}

// Steuert zum untersten Modul und weicht nahen Bomben aus: so lange, bis das Spiel vorbei ist oder die Punkte reichen
static int bot(int target) {
	unsigned items = addr("_items"), dock = addr("_dockX"), score = addr("_score"), playing = addr("_playing");
	int frames = 0;
	while (rd(playing) && (rd(score) | rd(score + 1) << 8) < target && frames < 40000) {
		int best = -1, x = 0;
		for (int i = 0; i < 5; ++i) {
			unsigned it = items + i * 5;
			int y = (rd(it + 3) | rd(it + 4) << 8) >> 4;
			if (rd(it) && rd(it + 1) != 2 && y > best) {
				best = y;
				x = rd(it + 2);
			}
		}
		int now = rd(dock), want = now, least = 1 << 20;
		for (int to = 0; to <= 128; ++to) {
			int cost = abs(to - now) + (best < 0 ? 0 : abs(to - (x - 8)) > 14 ? 1000 : abs(to - (x - 8)) * 2);
			for (int i = 0; i < 5; ++i) {
				unsigned it = items + i * 5;
				int y = (rd(it + 3) | rd(it + 4) << 8) >> 4, bx = rd(it + 2);
				if (rd(it) && rd(it + 1) == 2 && y > 80 && y < 134 && bx + 14 > to && bx + 2 < to + 32) {
					cost += 5000;
				}
			}
			if (cost < least) {
				least = cost;
				want = to;
			}
		}
		run(1, abs(want - now) < 2 ? 0 : want < now ? KEY_LEFT : KEY_RIGHT);
		++frames;
	}
	printf("%d Punkte nach %d Sekunden\n", rd(score) | rd(score + 1) << 8, frames / 60);
	return rd(score) | rd(score + 1) << 8;
}

int main(int argc, char** argv) {
	CHECK(argc == 5);
	static uint8_t rom[0x8000];
	FILE* f = fopen(argv[1], "rb");
	CHECK(f && fread(rom, 1, sizeof(rom), f) == sizeof(rom));
	fclose(f);
	s_noi = argv[2];
	s_prefix = argv[4];
	remove(argv[3]);

	s_e = engineCreate(rom, sizeof(rom), argv[3]);
	CHECK(s_e);
	unsigned level = addr("_level"), playing = addr("_playing"), record = addr("_record"), dock = addr("_dockX");
	run(60, 0);
	shot("titel");
	CHECK(rd(playing) == 0 && rd(level) == 0);
	run(3, KEY_DOWN), run(3, 0);
	CHECK(rd(level) == 1);
	run(3, KEY_UP), run(3, 0);
	CHECK(rd(level) == 0);
	run(3, KEY_A), run(10, 0);
	CHECK(rd(playing) == 1);
	int before = rd(dock);
	run(10, KEY_LEFT), run(2, 0);
	CHECK(rd(dock) < before);
	before = rd(dock);
	run(1, KEY_A), run(12, 0); // Sprint in die letzte Richtung
	CHECK(rd(dock) <= before - 35);
	s_peak = 0;
	int score = bot(20);
	printf("Lautester Ton: %d\n", s_peak);
	CHECK(score >= 20 && s_peak > 100);
	run(3, 0);
	int shown = 0; // Anzeige oben links, Kacheln sind Zeichen minus 32
	for (int i = 0; i < 3; ++i) {
		int tile = ((uint8_t*) ((struct GB*) s_e->core->board)->video.vram)[0x1821 + i];
		shown = shown * 10 + tile + 32 - '0';
	}
	CHECK(shown == (rd(addr("_score")) | rd(addr("_score") + 1) << 8));
	shot("spiel");
	for (int i = 0; i < 6000 && rd(playing); ++i) { // nichts mehr tun: das Spiel muss enden
		run(1, 0);
	}
	CHECK(!rd(playing));
	run(60, 0);
	shot("ende");
	int saved = rd(record) | rd(record + 1) << 8;
	CHECK(saved >= 20);
	run(3, KEY_A), run(30, 0);
	CHECK(rd(playing) == 0);
	engineDestroy(s_e);

	s_e = engineCreate(rom, sizeof(rom), argv[3]);
	run(30, 0);
	CHECK((rd(record) | rd(record + 1) << 8) == saved);
	printf("Rekord %d bleibt nach dem Beenden erhalten\n", saved);
	for (int l = 0; l < 3; ++l) { // jede Stufe muss gut spielbar sein
		run(3, KEY_A), run(10, 0);
		CHECK(rd(playing) && rd(level) == l);
		printf("Stufe %d: ", l + 1);
		bot(150);
		for (int i = 0; i < 6000 && rd(playing); ++i) {
			run(1, 0);
		}
		run(60, 0), run(3, KEY_A), run(20, 0), run(3, KEY_DOWN), run(3, 0);
	}
	engineDestroy(s_e);
	printf("Alles in Ordnung\n");
	return 0;
}
