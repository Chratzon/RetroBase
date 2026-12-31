// Dünne Schicht um mGBA: ein Spiel laden, Bild für Bild rechnen, Ton abholen. Ohne Android-Abhängigkeit.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define ENGINE_WIDTH 160
#define ENGINE_HEIGHT 144
#define ENGINE_FPS 59.7275 // Bildrate des Originals

// Tasten in der Reihenfolge der Hardware
enum { KEY_A = 1, KEY_B = 2, KEY_SELECT = 4, KEY_START = 8, KEY_RIGHT = 16, KEY_LEFT = 32, KEY_UP = 64, KEY_DOWN = 128 };

struct Engine;

// savePath: Datei für den Batterie-Spielstand, NULL = nichts speichern
struct Engine* engineCreate(const void* rom, size_t size, const char* savePath);
void engineDestroy(struct Engine* e);
void engineReset(struct Engine* e);
void engineRunFrame(struct Engine* e, uint32_t keys);
const uint32_t* enginePixels(const struct Engine* e); // 160x144, RGBA

// Töne pro Sekunde, bezogen auf ENGINE_FPS. Läuft der Fernseher schneller oder langsamer, passt der Aufrufer den Wert an.
void engineSetAudioRate(struct Engine* e, double rate);
int engineReadAudio(struct Engine* e, int16_t* stereo, int maxFrames);

// Leistungstest: rechnet das Spiel so schnell wie möglich, in mehreren Instanzen gleichzeitig.
// Ergebnis: Bilder pro Sekunde der langsamsten Instanz, < 0 bei Fehler.
double engineBenchmark(const void* rom, size_t size, int instances, int frames);
