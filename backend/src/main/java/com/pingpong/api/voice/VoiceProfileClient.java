package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
class VoiceProfileClient {
    private final String encoder;
    private final String speech;
    private final VoiceModelHttp http;
    private final JsonMapper json;

    VoiceProfileClient(
            @Value("${VOICE_ENCODER_URL:}") String encoder,
            @Value("${VOICE_CLONE_URL:}") String speech,
            VoiceModelHttp http,
            JsonMapper json) {
        this.encoder = encoder;
        this.speech = speech;
        this.http = http;
        this.json = json;
    }

    boolean enabled() {
        return !encoder.isBlank();
    }

    private static ApiException unavailable() {
        return new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }

    private URI voices() {
        if (!speech.endsWith("/v1/audio/speech")) throw unavailable();
        return URI.create(speech).resolve("voices");
    }

    // 1.7B Base의 2048개 float32를 검증한다. 벡터와 원음은 로그나 DB에 남기지 않는다.
    String extract(byte[] wav) {
        try {
            var request =
                    HttpRequest.newBuilder(URI.create(encoder))
                            .header("Content-Type", "audio/wav")
                            .timeout(Duration.ofSeconds(3))
                            .POST(HttpRequest.BodyPublishers.ofByteArray(wav))
                            .build();
            var response = http.send(request, 8192);
            if (response.statusCode() != 200
                    || response.body().length != 8192
                    || !response.headers()
                            .firstValue("Content-Type")
                            .orElse("")
                            .equals("application/octet-stream")
                    || response.headers().firstValue("Content-Encoding").isPresent())
                throw unavailable();
            var values = new float[2048];
            ByteBuffer.wrap(response.body())
                    .order(ByteOrder.LITTLE_ENDIAN)
                    .asFloatBuffer()
                    .get(values);
            boolean nonzero = false;
            for (float value : values) {
                if (!Float.isFinite(value)) throw unavailable();
                nonzero |= value != 0;
            }
            if (!nonzero) throw unavailable();
            return json.writeValueAsString(values);
        } catch (IllegalArgumentException | JacksonException e) {
            throw unavailable();
        }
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

    void register(UUID id, String embedding) {
        try {
            String boundary = "pp-" + UUID.randomUUID();
            String body =
                    part(boundary, "name", name(id))
                            + part(boundary, "consent", id.toString())
                            + part(boundary, "speaker_embedding", embedding)
                            + "--"
                            + boundary
                            + "--\r\n";
            var request =
                    HttpRequest.newBuilder(voices())
                            .timeout(Duration.ofSeconds(2))
                            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                            .POST(HttpRequest.BodyPublishers.ofString(body))
                            .build();
            var response = http.send(request, 8192);
            if (response.statusCode() != 200) throw unavailable();
            var result = json.readTree(response.body());
            var voice = result.path("voice");
            if (!result.path("success").isBoolean()
                    || !result.path("success").asBoolean()
                    || !name(id).equals(voice.path("name").asString())
                    || !"direct".equals(voice.path("embedding_source").asString())
                    || voice.path("embedding_dim").asInt(0) != 2048) throw unavailable();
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
