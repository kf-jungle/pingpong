package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;

final class VoiceAudio {
    private VoiceAudio() {}

    private static byte[] header(int rate, int bytes) {
        return ByteBuffer.allocate(44)
                .order(ByteOrder.LITTLE_ENDIAN)
                .put("RIFF".getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                .putInt(36 + bytes)
                .put("WAVEfmt ".getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                .putInt(16)
                .putShort((short) 1)
                .putShort((short) 1)
                .putInt(rate)
                .putInt(rate * 2)
                .putShort((short) 2)
                .putShort((short) 16)
                .put("data".getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                .putInt(bytes)
                .array();
    }

    // 브라우저의 encodeWav 형식만 모델에 전달한다. 확장자와 S3 메타데이터만 믿지 않는다.
    static void validateReference(byte[] wav) {
        int bytes = wav.length - 44;
        if (bytes < 32000 * 2
                || bytes > 32000 * 40
                || bytes % 2 != 0
                || !Arrays.equals(header(16000, bytes), 0, 44, wav, 0, 44)
                || firstSound(wav, 44, 16000, 25, false) < 0)
            throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
    }

    private static final int AUTOMATIC_SECONDS = 3;
    static final long AUTOMATIC_BYTES = 44 + AUTOMATIC_SECONDS * 32000L;

    static void validateAutomatic(byte[] wav) {
        // 클라이언트의 선별 외에도 서버에서 3초 중 적어도 2초는 말소리 수준인지 확인한다.
        if (wav.length != AUTOMATIC_BYTES) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
        var data = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN);
        int audible = 0;
        int frame = 320;
        for (int pos = 44; pos < wav.length; pos += 2 * frame) {
            long sum = 0;
            long energy = 0;
            int clips = 0;
            for (int i = 0; i < frame; i++) {
                int sample = data.getShort(pos + 2 * i);
                sum += sample;
                energy += sample * sample;
                if (Math.abs(sample) >= 32440) clips++;
            }
            // 직류 오프셋이나 포화된 마이크를 말소리로 세지 않는다.
            if (clips > 3) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
            if (energy * frame - sum * sum >= 413L * 413 * frame * frame) audible++;
        }
        // 20ms 프레임 중 최소 2/3가 기준을 넘어야 한다.
        if (audible * 3 < AUTOMATIC_SECONDS * 50 * 2)
            throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
    }

    // 20ms 단위로 -38 dBFS를 넘는 구간을 센다. 문구 일치나 화자 수를 판정하지 않는다.
    private static int firstSound(
            byte[] audio, int offset, int rate, int required, boolean consecutive) {
        var data = ByteBuffer.wrap(audio).order(ByteOrder.LITTLE_ENDIAN);
        int frame = rate / 50;
        int first = -1;
        int count = 0;
        for (int pos = offset; pos + frame * 2 <= audio.length; pos += frame * 2) {
            long energy = 0;
            for (int i = 0; i < frame; i++) {
                int value = data.getShort(pos + 2 * i);
                energy += value * value;
            }
            if (energy >= 413L * 413 * frame) {
                if (first < 0) first = pos;
                if (++count == required) return first;
            } else if (consecutive) {
                first = -1;
                count = 0;
            }
        }
        return -1;
    }

    // 검증된 16kHz WAV에서 등록용 사본만 vLLM-Omni의 30초 한도에 맞춘다.
    static byte[] registrationSample(byte[] wav) {
        int samples = (wav.length - 44) / 2;
        int limit = 16000 * 30;
        if (samples <= limit) return wav;
        int first = firstSound(wav, 44, 16000, 1, false);
        int offset = Math.min(samples - limit, Math.max(0, (first - 44) / 2 - 1600));
        byte[] sample = clip(wav, offset, limit);
        validateReference(sample);
        return sample;
    }

    static byte[] clip(byte[] wav, int offset, int samples) {
        int bytes = samples * 2;
        return ByteBuffer.allocate(44 + bytes)
                .put(header(16000, bytes))
                .put(wav, 44 + offset * 2, bytes)
                .array();
    }

    static byte[] playback(byte[] pcm) {
        // 모델에 원시 PCM을 요청했다. WAV 헤더가 섞인 응답은 다시 감싸지 않는다.
        var prefix = ByteBuffer.wrap(pcm);
        if (pcm.length % 2 != 0
                || pcm.length > 48000 * 30
                || (pcm.length >= 12
                        && prefix.getInt(0) == 0x52494646
                        && prefix.getInt(8) == 0x57415645))
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        int start = firstSound(pcm, 0, 24000, 2, true);
        if (start < 0) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        // 첫 자음이 잘리지 않도록 100ms를 남긴다.
        int skip = Math.max(0, start - 4800);
        int bytes = pcm.length - skip;
        return ByteBuffer.allocate(44 + bytes)
                .put(header(24000, bytes))
                .put(pcm, skip, bytes)
                .array();
    }
}
