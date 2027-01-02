package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
final class VoiceEmbeddingClient {
    static final String ENCODER = "qwen3-tts-base-1.7b-v1";
    private final VoiceModelHttp http;
    private final String url;
    private final String token;

    VoiceEmbeddingClient(
            VoiceModelHttp http,
            @Value("${VOICE_EMBEDDING_URL:}") String url,
            @Value("${VOICE_EMBEDDING_TOKEN:}") String token) {
        this.http = http;
        this.url = url;
        this.token = token;
    }

    void requireConfigured() {
        if (url.isBlank() || token.isBlank() || token.length() < 32) throw unavailable();
    }

    byte[] extract(byte[] wav) {
        requireConfigured();
        try {
            var request =
                    HttpRequest.newBuilder(URI.create(url))
                            .timeout(Duration.ofSeconds(6))
                            .header("Content-Type", "audio/wav")
                            .header("Authorization", "Bearer " + token)
                            .POST(HttpRequest.BodyPublishers.ofByteArray(wav))
                            .build();
            var response = http.send(request, 8192);
            if (response.statusCode() != 200
                    || !response.headers().firstValue("X-Voice-Encoder").orElse("").equals(ENCODER)
                    || !response.headers()
                            .firstValue("Content-Type")
                            .orElse("")
                            .equals("application/octet-stream")) throw unavailable();
            floats(response.body());
            return response.body();
        } catch (IllegalArgumentException e) {
            throw unavailable();
        }
    }

    static float[] floats(byte[] bytes) {
        if (bytes.length != 8192) throw unavailable();
        var values = new float[2048];
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(values);
        boolean nonzero = false;
        for (float value : values) {
            if (!Float.isFinite(value) || Math.abs(value) > 65504) throw unavailable();
            if (value != 0) nonzero = true;
        }
        if (!nonzero) throw unavailable();
        return values;
    }

    private static ApiException unavailable() {
        return new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }
}
