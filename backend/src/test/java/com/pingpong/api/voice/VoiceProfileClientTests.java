package com.pingpong.api.voice;

import static org.assertj.core.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class VoiceProfileClientTests {
    @Test
    @DisplayName("1.7B 특징값만 등록하고 등록명으로 미리 듣기와 삭제를 요청한다")
    void profileLifecycle() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        UUID id = UUID.fromString("12345678-90ab-cdef-1234-567890abcdef");
        String name = VoiceProfileClient.name(id);
        var json = JsonMapper.builder().build();
        var embedding = ByteBuffer.allocate(8192).order(ByteOrder.LITTLE_ENDIAN);
        embedding.putFloat(0, 1.25f);
        var form = new AtomicReference<String>();
        var body = new AtomicReference<String>();
        var deleted = new AtomicReference<String>();
        server.createContext(
                "/embedding",
                ex -> {
                    ex.getRequestBody().readAllBytes();
                    ex.getResponseHeaders().set("Content-Type", "application/octet-stream");
                    ex.sendResponseHeaders(200, 8192);
                    try (var out = ex.getResponseBody()) {
                        out.write(embedding.array());
                    }
                });
        server.createContext(
                "/v1/audio/voices",
                ex -> {
                    byte[] reply;
                    if (ex.getRequestMethod().equals("DELETE")) {
                        deleted.set(ex.getRequestURI().getPath());
                        reply = "{\"success\":true}".getBytes(StandardCharsets.UTF_8);
                    } else {
                        form.set(
                                new String(
                                        ex.getRequestBody().readAllBytes(),
                                        StandardCharsets.UTF_8));
                        reply =
                                ("""
                                {"success":true,"voice":{"name":"%s","embedding_source":"direct","embedding_dim":2048}}
                                """)
                                        .formatted(name)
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
            var client = new VoiceProfileClient(base + "/embedding", speech, http, json);
            String vector = client.extract(new byte[] {1, 2});
            assertThat(json.readTree(vector).size()).isEqualTo(2048);
            client.register(id, vector);
            assertThat(form.get())
                    .contains(
                            name,
                            "name=\"consent\"",
                            id.toString(),
                            "name=\"speaker_embedding\"",
                            vector)
                    .doesNotContain("audio_sample", "ref_audio");
            new QwenCloneClient(speech, json, http).previewProfile(id);
            assertThat(json.readTree(body.get()).get("voice").asString()).isEqualTo(name);
            assertThat(body.get()).doesNotContain("ref_audio", "speaker_embedding");
            client.delete(id);
            assertThat(deleted.get()).isEqualTo("/v1/audio/voices/" + name);
            embedding.putFloat(0, Float.NaN);
            assertThatThrownBy(() -> client.extract(new byte[] {1}))
                    .hasMessage("VOICE_CLONE_UNAVAILABLE");
        } finally {
            server.stop(0);
        }
    }
}
