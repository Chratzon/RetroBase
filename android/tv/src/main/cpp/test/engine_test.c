// Prüft die Engine auf dem PC: engine_test <spiel.gb> [reaktion]
#include "../engine.h"

#include <stdio.h>
#include <stdlib.h>

#define CHECK(c) do { if (!(c)) { printf("FEHLER Zeile %d: %s\n", __LINE__, #c); return 1; } } while (0)

int main(int argc, char** argv) {
	CHECK(argc > 1);
	FILE* f = fopen(argv[1], "rb");
	CHECK(f);
	static uint8_t rom[8 << 20];
	size_t size = fread(rom, 1, sizeof(rom), f);
	fclose(f);

	uint8_t junk[1024] = { 0 };
	CHECK(!engineCreate(junk, sizeof(junk), NULL));

	struct Engine* e = engineCreate(rom, size, NULL);
	CHECK(e);
	int16_t audio[2 * 2048];
	int samples = 0;
	for (int i = 0; i < 300; ++i) {
		engineRunFrame(e, 0);
		samples += engineReadAudio(e, audio, 2048);
	}
	printf("Toene pro Bild: %.1f\n", samples / 300.0);
	CHECK(samples > 300 * 790 && samples < 300 * 815); // 48000 / 59,7275 = 803,6

	if (argc > 2) { // Reaktionstest: Bild wird dunkel, solange eine Taste gehalten wird
		CHECK((enginePixels(e)[80 * 160 + 80] & 0xFFFFFF) == 0xFFFFFF);
		int frames = 0;
		while ((enginePixels(e)[80 * 160 + 80] & 0xFF) > 0x80 && frames < 10) {
			engineRunFrame(e, KEY_A);
			++frames;
		}
		printf("Taste sichtbar nach %d Bild(ern)\n", frames);
		CHECK(frames <= 2);
	}
	engineDestroy(e);
	printf("1 Instanz: %.0f Bilder/s, 2 Instanzen: %.0f Bilder/s\n", engineBenchmark(rom, size, 1, 3000), engineBenchmark(rom, size, 2, 3000));
	return 0;
}
