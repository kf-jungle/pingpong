package com.pingpong.api.voice;

import static org.assertj.core.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class VoiceProfileClientTests {
    @Test
    @DisplayName("원본 WAV를 한 번 등록하고 등록명으로 미리 듣기와 삭제를 요청한다")
    void profileLifecycle() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        UUID id = UUID.fromString("12345678-90ab-cdef-1234-567890abcdef");
        String name = VoiceProfileClient.name(id);
        var json = JsonMapper.builder().build();
        byte[] wav = VoiceAudio.clip(new byte[64044], 0, 32000);
        Arrays.fill(wav, 44, wav.length, (byte) 0xfa);
        var replySize = new java.util.concurrent.atomic.AtomicInteger(wav.length);
        var contentType = new AtomicReference<String>();
        var form = new AtomicReference<String>();
        var body = new AtomicReference<String>();
        var deleted = new AtomicReference<String>();
        server.createContext(
                "/v1/audio/voices",
                ex -> {
                    byte[] reply;
                    if (ex.getRequestMethod().equals("DELETE")) {
                        deleted.set(ex.getRequestURI().getPath());
                        reply = "{\"success\":true}".getBytes(StandardCharsets.UTF_8);
                    } else {
                        contentType.set(ex.getRequestHeaders().getFirst("Content-Type"));
                        form.set(
                                new String(
                                        ex.getRequestBody().readAllBytes(),
                                        StandardCharsets.ISO_8859_1));
                        reply =
                                ("""
                                {"success":true,"voice":{"id":"%s","name":"%s","consent":"%s","mime_type":"audio/wav","file_size":%d}}
                                """)
                                        .formatted(name, name, id, replySize.get())
                                        .getBytes(StandardCharsets.UTF_8);
                    }
                    ex.sendResponseHeaders(200, reply.length);
                    try (var out = ex.getResponseBody()) {
                        out.write(reply);
                    }
                });
        server.createContext(
                "/v1/audio/speech",
                ex -> {
                    body.set(
                            new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                    byte[] pcm = new byte[4800];
                    Arrays.fill(pcm, (byte) 20);
                    ex.getResponseHeaders().set("Content-Type", "audio/pcm");
                    ex.sendResponseHeaders(200, pcm.length);
                    try (var out = ex.getResponseBody()) {
                        out.write(pcm);
                    }
                });
        server.start();
        try (var http = new VoiceModelHttp()) {
            String speech = base + "/v1/audio/speech";
            var client = new VoiceProfileClient(true, speech, http, json);
            client.register(id, wav);
            assertThat(contentType.get()).startsWith("multipart/form-data; boundary=");
            String boundary = contentType.get().split("boundary=")[1];
            assertThat(form.get())
                    .startsWith("--" + boundary + "\r\n")
                    .contains(
                            "name=\"name\"\r\n\r\n" + name,
                            "name=\"consent\"\r\n\r\n" + id,
                            "name=\"audio_sample\"; filename=\"sample.wav\"")
                    .endsWith(
                            "Content-Type: audio/wav\r\n\r\n"
                                    + new String(wav, StandardCharsets.ISO_8859_1)
                                    + "\r\n--"
                                    + boundary
                                    + "--\r\n")
                    .doesNotContain("speaker_embedding", "ref_audio");
            new QwenCloneClient(speech, json, http).previewProfile(id, "안녕하세요.");
            assertThat(json.readTree(body.get()).get("input").asString()).isEqualTo("안녕하세요.");
            assertThat(json.readTree(body.get()).get("voice").asString()).isEqualTo(name);
            assertThat(json.readTree(body.get()).get("x_vector_only_mode").asBoolean()).isTrue();
            assertThat(json.readTree(body.get()).get("task_type").asString()).isEqualTo("Base");
            assertThat(body.get()).doesNotContain("ref_audio", "speaker_embedding", "audio_sample");
            client.delete(id);
            assertThat(deleted.get()).isEqualTo("/v1/audio/voices/" + name);
            replySize.decrementAndGet();
            assertThatThrownBy(() -> client.register(id, wav))
                    .hasMessage("VOICE_CLONE_UNAVAILABLE");
        } finally {
            server.stop(0);
        }
    }

    @Test
    @DisplayName("30초가 넘는 녹음은 앞 무음을 줄여 후반 발화를 포함하고 원본은 유지한다")
    void longRecording() {
        byte[] wav = VoiceAudio.clip(new byte[44 + 32000 * 40], 0, 16000 * 40);
        Arrays.fill(wav, 44 + 32000 * 39, wav.length, (byte) 20);
        byte[] sample = VoiceAudio.registrationSample(wav);
        assertThat(sample).hasSize(44 + 32000 * 30);
        VoiceAudio.validateReference(sample);
        assertThat(VoiceAudio.registrationSample(sample)).isSameAs(sample);
        VoiceAudio.validateReference(wav);
    }
}
