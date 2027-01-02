package com.pingpong.api.call;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.Lang;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "VOICE_CLONE_WORKER_TOKEN=" + InterpretationQualityTests.TOKEN)
@Sql(
        statements =
                "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES ('r_1', '테스트 방', 'pubg', 4, 'private')")
@Sql(
        executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD,
        statements = {
            "DELETE FROM interpretation_quality WHERE room_id = 'r_1'",
            "DELETE FROM rooms WHERE room_id = 'r_1'"
        })
class InterpretationQualityTests {
    static final String TOKEN = "local-only-quality-contract-test-token";
    private static final Instant ENDED = Instant.parse("2026-12-30T12:00:00Z");

    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired InterpretationQuality quality;

    private int send(String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/internal/ai-events"))
                        .header("Authorization", "Bearer " + TOKEN)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }

    @Test
    @DisplayName("같은 기록을 다시 받아도 한 번만 저장하고, 새 항목이 없는 이전 형식도 받는다")
    void savesOnceAndAcceptsOldFormat() throws Exception {
        var example = Files.readString(Path.of("../contracts/internal/quality.recorded.json"));
        assertThat(send(example)).isEqualTo(204);
        assertThat(send(example)).isEqualTo(204);
        assertThat(
                        db.queryForMap(
                                "SELECT total_ms, stt_ms, translation_ms, tts_ms, audio_ms, voice"
                                        + " FROM interpretation_quality WHERE room_id = 'r_1'"))
                .containsEntry("total_ms", 1575)
                .containsEntry("stt_ms", 110)
                .containsEntry("translation_ms", 340)
                .containsEntry("tts_ms", 620)
                .containsEntry("audio_ms", 2400)
                .containsEntry("voice", "default");

        var old =
                example.replace("\"e_9\"", "\"e_10\"")
                        .replaceAll(",\\s*\"audio_ms\": 2400,\\s*\"voice\": \"default\"", "");
        assertThat(old).doesNotContain("audio_ms", "voice");
        assertThat(send(old)).isEqualTo(204);
        assertThat(
                        db.queryForMap(
                                "SELECT audio_ms, voice FROM interpretation_quality WHERE event_id = 'e_10'"))
                .containsEntry("audio_ms", null)
                .containsEntry("voice", null);

        assertThat(send(example.replace("\"e_9\"", "\"e_11\"").replace("\"default\"", "\"robot\"")))
                .isEqualTo(422);
        assertThat(db.queryForObject("SELECT count(*) FROM interpretation_quality", Integer.class))
                .isEqualTo(2);
    }

    @Test
    @DisplayName("방별 요약이 느린 말과 원인 단계를 짚고, 방을 지운 뒤에도 남는다")
    void summarizesRoom() {
        // 합성이 길어진 말 9개(1000~1800ms)와 앞 음성을 기다린 말 2개
        for (int n = 0; n < 9; n++) save("e_" + n, 500, 200 + n * 100, 1000 + n * 100);
        save("e_wait1", 500, 200, 2900);
        save("e_wait2", 500, 200, 3000);
        // 20초를 넘겨 끊은 말과 통역하지 못한 말은 지연에서 뺀다.
        save("e_cut", 0, 100, 400);
        save("e_original", 500, null, 5000, InterpretationResult.ORIGINAL, ModelStage.TTS);
        save("e_skipped", 500, null, null, InterpretationResult.SKIPPED, null);

        assertThat(quality.summarize("r_1"))
                .containsExactly(
                        new RoomMetricsResponse.Direction(
                                Lang.KO,
                                Lang.EN,
                                11,
                                12,
                                1,
                                0,
                                1,
                                1500,
                                3000,
                                // 통역음을 내보냈는데 기기의 답이 없는 말은 모두 미보고다.
                                new RoomMetricsResponse.Playback(
                                        0, null, null, false, 0, null, null, false, 0, 12, 0, 0, 0,
                                        0)));

        db.update("DELETE FROM rooms WHERE room_id = 'r_1'");
        assertThat(
                        db.queryForMap(
                                "SELECT * FROM interpretation_quality_summary WHERE room_id = 'r_1'"))
                .containsEntry("measured_count", 11L)
                .containsEntry("avg_ms", 1682)
                .containsEntry("p50_ms", 1500)
                .containsEntry("p95_ms", 3000)
                .containsEntry("min_ms", 1000)
                .containsEntry("max_ms", 3000)
                .containsEntry("slow_stage", "wait")
                .containsEntry("interpreted", 12L)
                .containsEntry("original", 1L)
                .containsEntry("skipped", 1L)
                .containsEntry("tts_failed", 1L);
        assertThat(
                        db.queryForList(
                                "SELECT event_id FROM interpretation_quality_detail"
                                        + " WHERE room_id = 'r_1' AND speed = ? ORDER BY total_ms",
                                String.class,
                                "slow"))
                .containsExactly("e_wait1", "e_wait2");
        assertThat(
                        db.queryForList(
                                "SELECT longest_stage FROM interpretation_quality_detail"
                                        + " WHERE room_id = 'r_1' AND speed = ? ORDER BY total_ms",
                                String.class,
                                "fast"))
                .containsExactly("endpoint", "endpoint");
    }

    private void save(String id, int endpoint, int tts, int total) {
        save(id, endpoint, tts, total, InterpretationResult.INTERPRETED, null);
    }

    private void save(
            String id,
            int endpoint,
            @Nullable Integer tts,
            @Nullable Integer total,
            InterpretationResult result,
            @Nullable ModelStage failed) {
        quality.save(
                new QualityRecordedEvent(
                        id,
                        "r_1",
                        ENDED,
                        new QualityRecordedData(
                                "u_" + id,
                                Lang.KO,
                                Lang.EN,
                                ENDED,
                                ENDED.plusMillis(endpoint),
                                new StageDurations(100, 200, tts),
                                total,
                                result,
                                failed,
                                2400,
                                null)));
    }
}
