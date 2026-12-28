package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
class VoiceProfileClient {
    private final boolean enabled;
    private final String speech;
    private final VoiceModelHttp http;
    private final JsonMapper json;

    VoiceProfileClient(
            @Value("${VOICE_PROFILE_ENABLED:false}") boolean enabled,
            @Value("${VOICE_CLONE_URL:}") String speech,
            VoiceModelHttp http,
            JsonMapper json) {
        this.enabled = enabled;
        this.speech = speech;
        this.http = http;
        this.json = json;
    }

    boolean enabled() {
        return enabled;
    }

    private static ApiException unavailable() {
        return new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }

    private URI voices() {
        if (!speech.endsWith("/v1/audio/speech")) throw unavailable();
        return URI.create(speech).resolve("voices");
    }

    static String name(UUID id) {
        return "pp_" + id.toString().replace("-", "");
    }

    private String part(String boundary, String key, String value) {
        return "--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\""
                + key
                + "\"\r\n\r\n"
                + value
                + "\r\n";
    }

    void register(UUID id, byte[] wav) {
        try {
            byte[] audio = VoiceAudio.registrationSample(wav);
            String boundary = "pp-" + UUID.randomUUID();
            String header =
                    part(boundary, "name", name(id))
                            + part(boundary, "consent", id.toString())
                            + "--"
                            + boundary
                            + "\r\n"
                            + "Content-Disposition: form-data; name=\"audio_sample\"; filename=\"sample.wav\"\r\n"
                            + "Content-Type: audio/wav\r\n\r\n";
            var body =
                    HttpRequest.BodyPublishers.concat(
                            HttpRequest.BodyPublishers.ofString(header),
                            HttpRequest.BodyPublishers.ofByteArray(audio),
                            HttpRequest.BodyPublishers.ofString("\r\n--" + boundary + "--\r\n"));
            var request =
                    HttpRequest.newBuilder(voices())
                            .timeout(Duration.ofSeconds(3))
                            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                            .POST(body)
                            .build();
            var response = http.send(request, 8192);
            if (response.statusCode() != 200) throw unavailable();
            var result = json.readTree(response.body());
            var voice = result.path("voice");
            if (!result.path("success").isBoolean()
                    || !result.path("success").asBoolean()
                    || !name(id).equals(voice.path("id").asString())
                    || !name(id).equals(voice.path("name").asString())
                    || !id.toString().equals(voice.path("consent").asString())
                    || !"audio/wav".equals(voice.path("mime_type").asString())
                    || voice.path("file_size").asInt(0) != audio.length) throw unavailable();
        } catch (IllegalArgumentException | JacksonException e) {
            throw unavailable();
        }
    }

    void delete(UUID id) {
        try {
            var request =
                    HttpRequest.newBuilder(URI.create(voices() + "/" + name(id)))
                            .timeout(Duration.ofSeconds(3))
                            .DELETE()
                            .build();
            var response = http.send(request, 8192);
            if (response.statusCode() == 404) {
                // 잘못된 프록시 경로나 모델 미지원 응답을 이미 삭제한 화자로 처리하지 않는다.
                var error = json.readTree(response.body()).path("error");
                if (error.path("code").asInt(0) == 404
                        && "NotFoundError".equals(error.path("type").asString())
                        && error.path("message").asString("").contains(name(id))) return;
                throw unavailable();
            }
            if (response.statusCode() != 200) throw unavailable();
            var ok = json.readTree(response.body()).path("success");
            if (!ok.isBoolean() || !ok.asBoolean()) throw unavailable();
        } catch (IllegalArgumentException | JacksonException e) {
            throw unavailable();
        }
    }
}
