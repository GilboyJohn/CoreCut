// SPDX-License-Identifier: AGPL-3.0-or-later
// One context per dedicated worker. Terminating the worker also cancels
// synchronous inference and releases the module's entire linear memory.
#include "whisper.h"
#include <cstdint>

static whisper_context *ctx = nullptr;

extern "C" {
int cc_load(void *weights, int bytes) {
    if (ctx || !weights || bytes != 59707625) return 0;
    auto params = whisper_context_default_params();
    params.use_gpu = false;
    ctx = whisper_init_from_buffer_with_params(weights, bytes, params);
    return ctx != nullptr;
}

// PCM is mono, normalized to [-1, 1] at 16 kHz. Language is zero for
// detection or two/three lowercase ASCII letters packed least byte first.
int cc_decode(const float *samples, int count, int language) {
    if (!ctx || !samples || count < 1 || count > 30 * WHISPER_SAMPLE_RATE) return -1;
    char code[] = {char(language), char(language >> 8), char(language >> 16), 0};
    if (language && whisper_lang_id(code) < 0) return -2;
    auto p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.n_threads = 1;
    p.language = language ? code : "auto";
    // Pad short sections with context while avoiding a full 30 s encoder
    // pass for each brief line. Whisper uses 50 audio positions per second.
    const int needed = (count + 319) / 320 + 160;
    p.audio_ctx = needed < 512 ? 512 : (needed < 1500 ? needed : 1500);
    p.translate = false;
    p.no_context = true;
    p.print_progress = p.print_realtime = p.print_timestamps = p.print_special = false;
    p.token_timestamps = true;
    p.split_on_word = true;
    p.max_len = 42;
    p.greedy.best_of = 1;
    p.temperature_inc = 0;
    // Keep explicit non-speech markers so the caption filter can reject them.
    p.suppress_nst = false;
    if (whisper_full(ctx, p, samples, count) != 0) return -1;
    return whisper_full_n_segments(ctx);
}

int cc_start(int i) { return int(whisper_full_get_segment_t0(ctx, i)); }
int cc_end(int i) { return int(whisper_full_get_segment_t1(ctx, i)); }
const char *cc_text(int i) { return whisper_full_get_segment_text(ctx, i); }
float cc_probability(int i) { return whisper_full_get_segment_no_speech_prob(ctx, i); }
}
