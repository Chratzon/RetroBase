#include "engine.h"

#include <fcntl.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include <mgba/core/blip_buf.h>
#include <mgba/core/config.h>
#include <mgba/core/core.h>
#include <mgba/core/log.h>
#include <mgba-util/vfs.h>

#define AUDIO_BUFFER 4096
#define MAX_INSTANCES 4

struct Engine {
	struct mCore* core;
	color_t* video;
};

static void quiet(struct mLogger* logger, int category, enum mLogLevel level, const char* format, va_list args) {
	(void) logger;
	(void) category;
	(void) level;
	(void) format;
	(void) args;
}

static struct mLogger s_logger = { .log = quiet };

struct Engine* engineCreate(const void* rom, size_t size, const char* savePath) {
	mLogSetDefaultLogger(&s_logger);
	struct VFile* vf = VFileMemChunk(rom, size);
	if (!vf) {
		return NULL;
	}
	struct mCore* core = mCoreFindVF(vf);
	if (!core) {
		vf->close(vf);
		return NULL;
	}
	struct Engine* e = calloc(1, sizeof(*e));
	e->core = core;
	core->init(core);
	mCoreInitConfig(core, NULL);
	mCoreConfigSetDefaultIntValue(&core->config, "sgb.borders", 0);
	core->opts.volume = 0x100; // 100 %, ohne Angabe bleibt mGBA stumm
	core->loadConfig(core, &core->config);

	// Platz auch für den großen Rahmen, falls ein Spiel ihn doch einschaltet
	e->video = calloc(256 * 224, sizeof(color_t));
	core->setVideoBuffer(core, e->video, ENGINE_WIDTH);
	core->setAudioBufferSize(core, AUDIO_BUFFER);
	if (!core->loadROM(core, vf)) {
		vf->close(vf);
		engineDestroy(e);
		return NULL;
	}
	if (savePath) {
		struct VFile* save = VFileOpen(savePath, O_CREAT | O_RDWR);
		if (save) {
			core->loadSave(core, save);
		}
	}
	core->reset(core);
	engineSetAudioRate(e, 48000);
	return e;
}

void engineDestroy(struct Engine* e) {
	if (!e) {
		return;
	}
	mCoreConfigDeinit(&e->core->config);
	e->core->deinit(e->core); // schreibt auch den Spielstand
	free(e->video);
	free(e);
}

void engineReset(struct Engine* e) {
	e->core->reset(e->core);
}

void engineRunFrame(struct Engine* e, uint32_t keys) {
	e->core->setKeys(e->core, keys);
	e->core->runFrame(e->core);
}

const uint32_t* enginePixels(const struct Engine* e) {
	return (const uint32_t*) e->video;
}

void engineSetAudioRate(struct Engine* e, double rate) {
	double clock = e->core->frequency(e->core);
	blip_set_rates(e->core->getAudioChannel(e->core, 0), clock, rate);
	blip_set_rates(e->core->getAudioChannel(e->core, 1), clock, rate);
}

int engineReadAudio(struct Engine* e, int16_t* stereo, int maxFrames) {
	struct blip_t* left = e->core->getAudioChannel(e->core, 0);
	struct blip_t* right = e->core->getAudioChannel(e->core, 1);
	int n = blip_samples_avail(left);
	if (n > maxFrames) {
		n = maxFrames;
	}
	blip_read_samples(left, stereo, n, true);
	blip_read_samples(right, stereo + 1, n, true);
	return n;
}

// ---------- Leistungstest ----------

struct Bench {
	const void* rom;
	size_t size;
	int frames;
	double fps;
	pthread_t thread;
};

static double now(void) {
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec + t.tv_nsec / 1e9;
}

static void* benchRun(void* arg) {
	struct Bench* b = arg;
	b->fps = -1;
	struct Engine* e = engineCreate(b->rom, b->size, NULL);
	if (!e) {
		return NULL;
	}
	int16_t audio[2 * 2048];
	double start = now();
	for (int i = 0; i < b->frames; ++i) {
		// Ab und zu Start und A drücken, damit das Spiel nicht nur im Titelbild steht
		int phase = i % 120;
		engineRunFrame(e, phase < 5 ? KEY_START : phase >= 60 && phase < 65 ? KEY_A : 0);
		engineReadAudio(e, audio, 2048);
	}
	b->fps = b->frames / (now() - start);
	engineDestroy(e);
	return NULL;
}

double engineBenchmark(const void* rom, size_t size, int instances, int frames) {
	struct Bench b[MAX_INSTANCES];
	if (instances < 1 || instances > MAX_INSTANCES) {
		return -1;
	}
	int started = 0;
	for (; started < instances; ++started) {
		b[started] = (struct Bench) { .rom = rom, .size = size, .frames = frames };
		if (pthread_create(&b[started].thread, NULL, benchRun, &b[started])) {
			break;
		}
	}
	double worst = started == instances ? 1e9 : -1;
	for (int i = 0; i < started; ++i) {
		pthread_join(b[i].thread, NULL);
		if (b[i].fps < worst) {
			worst = b[i].fps;
		}
	}
	return worst;
}
