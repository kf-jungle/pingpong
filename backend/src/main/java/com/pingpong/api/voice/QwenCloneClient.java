package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.Semaphore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
class QwenCloneClient implements AutoCloseable {
    private static final Map<String, String> LANGUAGES =
            Map.of("ko", "Korean", "en", "English", "ja", "Japanese", "zh", "Chinese");
    private final HttpClient http =
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final Semaphore slots = new Semaphore(4);
    private final String endpoint;
    private final JsonMapper json;

    QwenCloneClient(@Value("${VOICE_CLONE_URL:}") String endpoint, JsonMapper json) {
        this.endpoint = endpoint;
        this.json = json;
    }

    byte[] synthesize(byte[] reference, String text, String lang) {
        if (endpoint.isBlank() || !slots.tryAcquire())
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        try {
            var body =
                    Map.of(
                            "task_type",
                            "Base",
                            "language",
                            LANGUAGES.get(lang),
                            "input",
                            text,
                            "x_vector_only_mode",
                            true,
                            "response_format",
                            "pcm",
                            "max_new_tokens",
                            375,
                            "stream",
                            false,
                            "ref_audio",
                            "data:audio/wav;base64,"
                                    + Base64.getEncoder().encodeToString(reference));
            var request =
                    HttpRequest.newBuilder(URI.create(endpoint))
                            .timeout(Duration.ofSeconds(15))
                            .header("Content-Type", "application/json")
                            .POST(
                                    HttpRequest.BodyPublishers.ofByteArray(
                                            json.writeValueAsBytes(body)))
                            .build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
            var headers = response.headers();
            var type = headers.firstValue("Content-Type").orElse("").split(";")[0];
            if (response.statusCode() != 200
                    || !(type.equals("audio/pcm") || type.equals("application/octet-stream"))
                    || !headers.firstValue("x-audio-sample-rate").orElse("24000").equals("24000")
                    || !headers.firstValue("x-audio-channels").orElse("1").equals("1"))
                throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
            return VoiceAudio.playback(response.body());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        } catch (IOException | IllegalArgumentException ex) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        } finally {
            slots.release();
        }
    }

    @Override
    public void close() {
        http.close();
    }
}
