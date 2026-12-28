package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
class VoiceTranscriber {
    private final String endpoint;
    private final VoiceModelHttp http;
    private final JsonMapper json;

    VoiceTranscriber(
            @Value("${VOICE_STT_URL:}") String endpoint, VoiceModelHttp http, JsonMapper json) {
        this.endpoint = endpoint;
        this.http = http;
        this.json = json;
    }

    // PP-15와 같은 vLLM 요청. 정답 문구를 프롬프트에 넣으면 다른 문장을 읽어도 정답으로 인식될 수 있다.
    String recognize(byte[] clip) {
        if (endpoint.isBlank()) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        String boundary = UUID.randomUUID().toString();
        String delimiter = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"";
        String fields =
                delimiter
                        + "model\"\r\n\r\nQwen/Qwen3-ASR-0.6B\r\n"
                        + delimiter
                        + "language\"\r\n\r\nko\r\n"
                        + delimiter
                        + "temperature\"\r\n\r\n0\r\n"
                        + delimiter
                        + "response_format\"\r\n\r\njson\r\n"
                        + delimiter
                        + "file\"; filename=\"utterance.wav\"\r\nContent-Type: audio/wav\r\n\r\n";
        try {
            var request =
                    HttpRequest.newBuilder(URI.create(endpoint))
                            .timeout(Duration.ofSeconds(5))
                            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                            .POST(
                                    BodyPublishers.concat(
                                            BodyPublishers.ofString(fields),
                                            BodyPublishers.ofByteArray(clip),
                                            BodyPublishers.ofString(
                                                    "\r\n--" + boundary + "--\r\n")))
                            .build();
            var response = http.send(request, 16384);
            if (response.statusCode() == 200) {
                var node = json.readTree(response.body()).path("text");
                if (node.isString() && node.asString().length() <= 512)
                    return node.asString().strip();
            }
        } catch (IllegalArgumentException | JacksonException ex) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
        throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }
}
