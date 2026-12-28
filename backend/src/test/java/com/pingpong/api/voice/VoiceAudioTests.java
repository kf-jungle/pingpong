package com.pingpong.api.voice;

import static org.assertj.core.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class VoiceAudioTests {
    @Test
    @DisplayName("음성 인식 서버에 HTTP/2 전환 헤더 없이 녹음 본문 전체를 보낸다")
    void transcriptionBody() throws Exception {
        var request = new AtomicReference<byte[]>();
        var upgrade = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(
                "/v1/audio/transcriptions",
                exchange -> {
                    upgrade.set(exchange.getRequestHeaders().getFirst("Upgrade"));
                    request.set(exchange.getRequestBody().readAllBytes());
                    var reply =
                            "{\"text\":\"ok\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(200, reply.length);
                    try (var out = exchange.getResponseBody()) {
                        out.write(reply);
                    }
                });
        server.start();
        try (var http = new VoiceModelHttp()) {
            var client =
                    new VoiceTranscriber(
                            "http://127.0.0.1:"
                                    + server.getAddress().getPort()
                                    + "/v1/audio/transcriptions",
                            http,
                            JsonMapper.builder().build());
            byte[] audio = new byte[128000];
            Arrays.fill(audio, (byte) 7);
            assertThat(client.recognize(audio)).isEqualTo("ok");
            assertThat(upgrade.get()).isNull();
            assertThat(request.get()).containsSequence(audio);
        } finally {
            server.stop(0);
        }
    }

    @Test
    @DisplayName("Qwen Base에 대본과 ID 없이 기준음만 보내고 첫 소리 전 100ms를 남긴다")
    void cloneWithReference() throws Exception {
        var request = new AtomicReference<byte[]>();
        var upgrade = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(
                "/v1/audio/speech",
                exchange -> {
                    upgrade.set(exchange.getRequestHeaders().getFirst("Upgrade"));
                    request.set(exchange.getRequestBody().readAllBytes());
                    byte[] pcm = new byte[48000];
                    Arrays.fill(pcm, 24000, pcm.length, (byte) 20);
                    exchange.getResponseHeaders().set("Content-Type", "audio/pcm");
                    exchange.sendResponseHeaders(200, pcm.length);
                    try (var out = exchange.getResponseBody()) {
                        out.write(pcm);
                    }
                });
        server.start();
        var json = JsonMapper.builder().build();
        try (var http = new VoiceModelHttp()) {
            var requestTooLarge =
                    java.net.http.HttpRequest.newBuilder(
                                    java.net.URI.create(
                                            "http://127.0.0.1:"
                                                    + server.getAddress().getPort()
                                                    + "/v1/audio/speech"))
                            .timeout(java.time.Duration.ofSeconds(2))
                            .GET()
                            .build();
            assertThatThrownBy(() -> http.send(requestTooLarge, 256))
                    .hasMessage("VOICE_CLONE_UNAVAILABLE");
            var client =
                    new QwenCloneClient(
                            "http://127.0.0.1:"
                                    + server.getAddress().getPort()
                                    + "/v1/audio/speech",
                            json,
                            http);
            var wav = client.synthesize(new byte[] {1, 2, 3}, "이동", "ko");
            assertThat(upgrade.get()).isNull();
            var data = json.readTree(request.get());
            assertThat(data.get("task_type").asString()).isEqualTo("Base");
            assertThat(data.get("language").asString()).isEqualTo("Korean");
            assertThat(data.get("x_vector_only_mode").asBoolean()).isTrue();
            assertThat(data.get("ref_audio").asString()).isEqualTo("data:audio/wav;base64,AQID");
            assertThat(data.has("ref_text")).isFalse();
            assertThat(data.has("voice_sample_id")).isFalse();
            assertThat(wav.length).isEqualTo(44 + 4800 + 24000);
            assertThat(ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN).getInt(24))
                    .isEqualTo(24000);
        } finally {
            server.stop(0);
        }
    }

    @Test
    @DisplayName("무음, 잘린 파일, 다른 표본율의 기준음을 거절한다")
    void invalidAudio() {
        assertThatThrownBy(() -> VoiceAudio.playback(new byte[48000]))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
        byte[] pcm = new byte[96000];
        Arrays.fill(pcm, (byte) 7);
        var wav = VoiceAudio.playback(pcm);
        assertThatThrownBy(() -> VoiceAudio.validateReference(wav))
                .hasMessage("VOICE_SAMPLE_INVALID");
        ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN).putInt(24, 16000).putInt(28, 32000);
        VoiceAudio.validateReference(wav);
        assertThatThrownBy(() -> VoiceAudio.validateReference(Arrays.copyOf(wav, wav.length - 2)))
                .hasMessage("VOICE_SAMPLE_INVALID");
        Arrays.fill(wav, 44, wav.length, (byte) 0);
        assertThatThrownBy(() -> VoiceAudio.validateReference(wav))
                .hasMessage("VOICE_SAMPLE_INVALID");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(
            strings = {"encoded", "container", "invalid-type"})
    @DisplayName("압축 응답이나 WAV 파일, 잘못된 Content-Type을 원시 PCM으로 재생하지 않는다")
    void invalidResponse(String variant) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(
                "/",
                exchange -> {
                    exchange.getRequestBody().readAllBytes();
                    byte[] pcm = new byte[48000];
                    Arrays.fill(pcm, (byte) 20);
                    var headers = exchange.getResponseHeaders();
                    headers.set(
                            "Content-Type",
                            variant.equals("invalid-type") ? ";" : "application/octet-stream");
                    if (variant.equals("encoded")) headers.add("Content-Encoding", "gzip");
                    if (variant.equals("container")) pcm = VoiceAudio.playback(pcm);
                    exchange.sendResponseHeaders(200, pcm.length);
                    try (var out = exchange.getResponseBody()) {
                        out.write(pcm);
                    }
                });
        server.start();
        try (var http = new VoiceModelHttp()) {
            var client =
                    new QwenCloneClient(
                            "http://127.0.0.1:" + server.getAddress().getPort(),
                            JsonMapper.builder().build(),
                            http);
            assertThatThrownBy(() -> client.synthesize(new byte[] {1}, "이동", "ko"))
                    .hasMessage("VOICE_CLONE_UNAVAILABLE");
        } finally {
            server.stop(0);
        }
    }
}
