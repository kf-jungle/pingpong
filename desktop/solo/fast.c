/* 48 kHz stereo. The device thread never enters Python or waits on recognition. */
#include <math.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif

enum { N = 192, NN = 480, CAP = 256, CHANNELS = 2, SAMPLES = N * CHANNELS };
typedef float (*Filter)(void *, float *, const float *);
typedef struct {
    _Atomic unsigned read, write;
    float data[CAP][SAMPLES];
} Ring;

typedef struct {
    void *model;
    Filter filter;
    Ring file, analysis, voice;
    int from_file, direct;
    float suppression, volume, previous[2][SAMPLES], probability[2];
    float history[N * 2], last_filter[480];
    float transient, treble_gain, envelope, gain, bass1, bass2;
    _Atomic unsigned gaps, failure, count;
} Engine;

static unsigned pending(const Ring *r) { return atomic_load(&r->write) - atomic_load(&r->read); }

static int put(Ring *r, const float *x) {
    if (pending(r) >= CAP)
        return 0;
    unsigned pos = atomic_load(&r->write);
    memcpy(r->data[pos % CAP], x, sizeof(r->data[0]));
    atomic_store(&r->write, pos + 1);
    return 1;
}

static int take(Ring *r, float *x) {
    if (!pending(r))
        return 0;
    unsigned pos = atomic_load(&r->read);
    memcpy(x, r->data[pos % CAP], sizeof(r->data[0]));
    atomic_store(&r->read, pos + 1);
    return 1;
}

API int pp_block_size(void) { return N; }

API Engine *pp_create(void *model, Filter filter, int file, float volume) {
    if (!model || !filter || !(volume >= 0 && volume <= 1))
        return NULL;
    Engine *e = calloc(1, sizeof(*e));
    if (e) {
        e->model = model;
        e->filter = filter;
        e->from_file = file;
        e->volume = volume;
        e->suppression = 1.f;
    }
    return e;
}

API void pp_suppression(Engine *e, float strength) {
    if (strength >= 0 && strength <= 1)
        e->suppression = strength;
}

API void pp_direct(Engine *e) { e->direct = 1; }
API void pp_destroy(Engine *e) { free(e); }
API int pp_file(Engine *e, const float *x) { return put(&e->file, x); }
API int pp_voice(Engine *e, const float *x) { return put(&e->voice, x); }
API int pp_read(Engine *e, float *x) { return take(&e->analysis, x); }
API unsigned pp_ready(Engine *e) { return pending(&e->file); }
API unsigned pp_queued(Engine *e) { return pending(&e->voice); }
API unsigned pp_count(Engine *e) { return atomic_load(&e->count); }
API unsigned pp_gaps(Engine *e) { return atomic_load(&e->gaps); }
API unsigned pp_failed(Engine *e) { return atomic_load(&e->failure); }

static float unit(float v) { return fminf(1.f, fmaxf(0.f, v)); }
static float square(float v) { return v * v; }

/* RNNoise estimates activity from pairs of 4 ms blocks. Its delayed waveform
   is used only for energy statistics, never subtracted out of phase. The
   original stereo signal is delayed by exactly two device blocks. */
static int render(Engine *e, const float *in, float *out) {
    float nn[NN], center[N], voice[N];
    unsigned phase = atomic_load(&e->count) & 1;
    for (int i = 0; i < N; i++) {
        float l = in[2 * i], r = in[2 * i + 1];
        if (!isfinite(l) || !isfinite(r) || fabsf(l) > 8 || fabsf(r) > 8)
            return 0;
        e->history[phase * N + i] = (l + r) * 16384.f;
    }
    if (e->direct) {
        float speech[SAMPLES];
        int has_voice = take(&e->voice, speech);
        for (int j = 0; j < SAMPLES; j++) {
            float y = in[j] * e->volume + (has_voice ? speech[j] : 0.f);
            out[j] = fminf(.98f, fmaxf(-.98f, y));
        }
        return 1;
    }
    if (phase) {
        for (int i = 0; i < NN; i++) {
            int j = i * 4 / 5, k = j < 2 * N - 1 ? j + 1 : j;
            nn[i] = e->history[j] + (e->history[k] - e->history[j]) * ((i * 4 % 5) * .2f);
        }
        float probability = e->filter(e->model, e->last_filter, nn);
        if (!isfinite(probability))
            return 0;
        e->probability[0] = e->probability[1];
        e->probability[1] = probability;
    }
    float confidence = fmaxf(e->probability[0], e->probability[1]);
    float *old = e->previous[atomic_load(&e->count) & 1];
    float m2 = 0, s2 = 0, v2 = 0, dm = 0, ds = 0, dv = 0, last_side = 0;
    for (int i = 0; i < N; i++) {
        float v = e->last_filter[i * 5 / 4 + phase * 240] / 32768.f;
        if (!isfinite(v))
            return 0;
        float mid = (old[2 * i] + old[2 * i + 1]) * .5f, side = old[2 * i] - mid;
        center[i] = mid;
        voice[i] = v;
        m2 += square(mid);
        s2 += square(side);
        v2 += square(v);
        if (i) {
            dm += square(mid - center[i - 1]);
            ds += square(side - last_side);
            dv += square(v - voice[i - 1]);
        }
        last_side = side;
    }

    /* Prefer stereo transients over aggressive center suppression when effects overlap. */
    float ratio = sqrtf(v2 / (m2 + 1e-10f)), width = sqrtf(s2 / (m2 + 1e-10f));
    float edge = sqrtf(dv / (dm + 1e-10f));
    /* Low stereo width and a sustained voice favour center suppression.
       A diffuse field or quiet model output reduces false triggers. */
    float strength = unit((confidence - .16f) / .30f) * unit((.44f - width) / .18f);
    if (width > .14f && confidence < .86f)
        strength = 0;
    if (ratio < .08f && edge < .14f && width > .12f)
        strength = 0;
    if (width < .07f && (confidence > .09f || ratio > .19f))
        strength = 1;
    e->envelope = fmaxf(strength, e->envelope - .05f);
    if (width > .2f && confidence < .86f && ratio < .1f)
        e->envelope *= .3f;
    float attack = unit((sqrtf(ds * 2) - .17f) / .095f) * unit((sqrtf(dm * 2) - .60f) / .48f);
    e->transient = fmaxf(attack, e->transient * .91f);
    float target = unit(1.6f * e->envelope) * unit((.59f - width) / .23f);
    if (edge > .25f && confidence > .75f && width < .11f && attack < .5f)
        e->transient *= .22f;
    float bright = .97f * e->transient;
    float ramp = target > e->gain ? 1.f / 48.f : (attack > .65f ? 1.f / 32.f : 1.f / N);
    float speech[SAMPLES];
    int has_voice = take(&e->voice, speech);
    for (int i = 0; i < N; i++) {
        float g = e->gain + (target - e->gain) * unit((i + 1) * ramp);
        float residual = center[i];
        e->bass1 += .009f * (residual - e->bass1);
        e->bass2 += .009f * (e->bass1 - e->bass2);
        /* Keep a share of sharp stereo effects even while the voice gate is
           closed. The symmetric FIR reflects at the edges of this block. */
        float low = 0;
        for (int j = -20; j <= 20; j++) {
            int k = i + j;
            if (k < 0)
                k = -k;
            if (k >= N)
                k = 2 * N - 2 - k;
            low += center[k];
        }
        float hp = residual - .73f * low / 41.f;
        float treble = e->treble_gain + (bright - e->treble_gain) * unit((i + 1) / 28.f);
        float remove = e->suppression * g * (residual - .004f * e->bass2 - treble * hp);
        for (int ch = 0; ch < 2; ch++) {
            int j = 2 * i + ch;
            float y = (old[j] - remove) * e->volume + (has_voice ? speech[j] : 0.f);
            out[j] = fminf(.98f, fmaxf(-.98f, y));
        }
    }
    e->gain = target;
    e->treble_gain = bright;
    memcpy(old, in, sizeof(e->previous[0]));
    return 1;
}

/* PortAudio callback. File and duplex streams share the mixer and audio clock. */
API int pp_callback(const void *input, void *output, unsigned long frames, const void *timing,
                    unsigned long flags, void *user) {
    (void)timing;
    Engine *e = user;
    float file[SAMPLES];
    const float *x = input;
    if (flags & 15u)
        atomic_fetch_add(&e->gaps, 1);
    if (!output)
        return 2;
    if (frames != N || atomic_load(&e->failure))
        goto fail;
    if (e->from_file) {
        if (!take(&e->file, file))
            goto fail;
        x = file;
    }
    if (!x || !render(e, x, output) || !put(&e->analysis, x))
        goto fail;
    atomic_fetch_add(&e->count, 1);
    return 0;
fail:
    memset(output, 0, frames * CHANNELS * sizeof(float));
    atomic_store(&e->failure, 1);
    return 2;
}
