// Verbindet engine.c mit de.retrobase.tv.Engine
#include "engine.h"

#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <jni.h>
#include <stdlib.h>

#define FN(name) Java_de_retrobase_tv_Engine_##name
#define ENGINE(h) ((struct Engine*) (intptr_t) (h))

static jbyte* copyRom(JNIEnv* env, jbyteArray rom, jsize* size) {
	*size = (*env)->GetArrayLength(env, rom);
	jbyte* data = malloc(*size ? *size : 1);
	if (data) {
		(*env)->GetByteArrayRegion(env, rom, 0, *size, data);
	}
	return data;
}

JNIEXPORT jlong JNICALL FN(create)(JNIEnv* env, jclass cls, jbyteArray rom, jstring savePath) {
	jsize size;
	jbyte* data = copyRom(env, rom, &size);
	if (!data) {
		return 0;
	}
	const char* path = savePath ? (*env)->GetStringUTFChars(env, savePath, NULL) : NULL;
	struct Engine* e = engineCreate(data, size, path);
	if (path) {
		(*env)->ReleaseStringUTFChars(env, savePath, path);
	}
	free(data);
	return (jlong) (intptr_t) e;
}

JNIEXPORT void JNICALL FN(destroy)(JNIEnv* env, jclass cls, jlong h) {
	engineDestroy(ENGINE(h));
}

JNIEXPORT void JNICALL FN(reset)(JNIEnv* env, jclass cls, jlong h) {
	engineReset(ENGINE(h));
}

JNIEXPORT void JNICALL FN(runFrame)(JNIEnv* env, jclass cls, jlong h, jint keys) {
	engineRunFrame(ENGINE(h), keys);
}

JNIEXPORT jobject JNICALL FN(pixels)(JNIEnv* env, jclass cls, jlong h) {
	return (*env)->NewDirectByteBuffer(env, (void*) enginePixels(ENGINE(h)), ENGINE_WIDTH * ENGINE_HEIGHT * 4);
}

JNIEXPORT void JNICALL FN(setAudioRate)(JNIEnv* env, jclass cls, jlong h, jdouble rate) {
	engineSetAudioRate(ENGINE(h), rate);
}

JNIEXPORT jint JNICALL FN(readAudio)(JNIEnv* env, jclass cls, jlong h, jshortArray out) {
	int16_t buffer[2 * 2048];
	int max = (*env)->GetArrayLength(env, out) / 2;
	int n = engineReadAudio(ENGINE(h), buffer, max < 2048 ? max : 2048);
	(*env)->SetShortArrayRegion(env, out, 0, n * 2, buffer);
	return n;
}

JNIEXPORT jdouble JNICALL FN(benchmark)(JNIEnv* env, jclass cls, jbyteArray rom, jint instances, jint frames) {
	jsize size;
	jbyte* data = copyRom(env, rom, &size);
	if (!data) {
		return -1;
	}
	double fps = engineBenchmark(data, size, instances, frames);
	free(data);
	return fps;
}

// ---------- Wann war ein Bild wirklich am Ausgang? (EGL_ANDROID_get_frame_timestamps) ----------

static PFNEGLGETNEXTFRAMEIDANDROIDPROC s_nextFrameId;
static PFNEGLGETFRAMETIMESTAMPSANDROIDPROC s_frameTimestamps;

JNIEXPORT jboolean JNICALL FN(enableTimestamps)(JNIEnv* env, jclass cls) {
	s_nextFrameId = (PFNEGLGETNEXTFRAMEIDANDROIDPROC) eglGetProcAddress("eglGetNextFrameIdANDROID");
	s_frameTimestamps = (PFNEGLGETFRAMETIMESTAMPSANDROIDPROC) eglGetProcAddress("eglGetFrameTimestampsANDROID");
	if (!s_nextFrameId || !s_frameTimestamps) {
		return JNI_FALSE;
	}
	return eglSurfaceAttrib(eglGetCurrentDisplay(), eglGetCurrentSurface(EGL_DRAW), EGL_TIMESTAMPS_ANDROID, EGL_TRUE);
}

JNIEXPORT jlong JNICALL FN(nextFrameId)(JNIEnv* env, jclass cls) {
	EGLuint64KHR id = 0;
	if (!s_nextFrameId(eglGetCurrentDisplay(), eglGetCurrentSurface(EGL_DRAW), &id)) {
		return -1;
	}
	return (jlong) id;
}

// Zeitpunkt in Nanosekunden (wie System.nanoTime), -2 = steht noch nicht fest, -1 = unbekannt
JNIEXPORT jlong JNICALL FN(presentTime)(JNIEnv* env, jclass cls, jlong frameId) {
	const EGLint name = EGL_DISPLAY_PRESENT_TIME_ANDROID;
	EGLnsecsANDROID value = -1;
	if (!s_frameTimestamps(eglGetCurrentDisplay(), eglGetCurrentSurface(EGL_DRAW), (EGLuint64KHR) frameId, 1, &name, &value)) {
		return -1;
	}
	return value;
}
