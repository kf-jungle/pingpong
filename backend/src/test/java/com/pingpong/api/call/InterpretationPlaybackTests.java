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
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
            "DELETE FROM interpretation_playback WHERE room_id = 'r_1'",
            "DELETE FROM interpretation_quality WHERE room_id = 'r_1'",
            "DELETE FROM rooms WHERE room_id = 'r_1'"
        })
class InterpretationPlaybackTests {
    private static final Instant OUTPUT = Instant.parse("2027-01-01T12:00:00Z");

    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired InterpretationPlayback playback;
    @Autowired InterpretationQuality quality;

    private int send(String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/internal/ai-events"))
                        .header("Authorization", "Bearer " + InterpretationQualityTests.TOKEN)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }

    private static String example() throws Exception {
        return Files.readString(Path.of("../contracts/internal/playback.recorded.json"));
    }

    private int count() {
        return db.queryForObject("SELECT count(*) FROM interpretation_playback", Integer.class);
    }

    private Map<String, Object> summary() {
        return db.queryForMap(
                """
                SELECT *, array_to_string(clients, ',') AS client_list,
                    array_to_string(web_versions, ',') AS web_list,
                    array_to_string(worker_versions, ',') AS worker_list
                FROM interpretation_playback_summary WHERE room_id = 'r_1'
                """);
    }

    @Test
    @DisplayName("같은 재생 기록을 다시 받아도 한 번만 저장하고, 두 기기의 시각으로 지연을 구한다")
    void savesOnce() throws Exception {
        assertThat(send(example())).isEqualTo(204);
        assertThat(send(example())).isEqualTo(204);
        assertThat(
                        db.queryForMap(
                                "SELECT * FROM interpretation_playback_detail WHERE room_id = 'r_1'"))
                .containsEntry("event_id", "e_13")
                .containsEntry("utterance_id", "u_1")
                .containsEntry("listener_ref", "3f9c2a7b10de4e5f8a6b7c8d9e0f1a2b")
                .containsEntry("source_lang", "ko")
                .containsEntry("target_lang", "en")
                .containsEntry("status", "played")
                .containsEntry("reason", null)
                .containsEntry("device_speech_end_ms", -62)
                .containsEntry("endpoint_ms", 500)
                .containsEntry("output_ms", 940)
                .containsEntry("first_sound_ms", 1085)
                .containsEntry("last_sound_ms", 2460)
                .containsEntry("clock_error_ms", 9)
                .containsEntry("forced_end", false)
                .containsEntry("hidden", false)
                .containsEntry("client", "windows-chrome")
                .containsEntry("web_version", "index-Ab12Cd34.js")
                .containsEntry("worker_version", "3f9c2a7b10de")
                .containsEntry("category", "measured")
                .containsEntry("delay_ms", 1147)
                .containsEntry("completed_ms", 2522);
        assertThat(
                        db.queryForObject(
                                "SELECT occurred_at = '2026-12-24T03:00:00.940Z'"
                                        + " FROM interpretation_playback WHERE event_id = 'e_13'",
                                Boolean.class))
                .isTrue();

        // 이미 지워진 방의 기록은 오류 없이 버린다.
        assertThat(send(example().replace("\"e_13\"", "\"e_14\"").replace("\"r_1\"", "\"r_gone\"")))
                .isEqualTo(204);
        assertThat(count()).isEqualTo(1);
    }

    @Test
    @DisplayName("들렸지만 시각을 믿을 수 없거나, 어느 말인지 모르거나, 답이 없는 기록은 빈 값과 함께 받는다")
    void acceptsUnknownValues() throws Exception {
        var unknown =
                example()
                        .replace("\"device_speech_end_ms\": -62", "\"device_speech_end_ms\": null")
                        .replace("\"first_sound_ms\": 1085", "\"first_sound_ms\": null")
                        // 이전 워커는 이 필드를 보내지 않는다.
                        .replaceAll("\"last_sound_ms\": 2460,\\s*", "")
                        .replace("\"clock_error_ms\": 9", "\"clock_error_ms\": null")
                        .replace("\"hidden\": false", "\"hidden\": null")
                        .replace("\"windows-chrome\"", "null")
                        .replace("\"index-Ab12Cd34.js\"", "null")
                        .replace("\"3f9c2a7b10de\"", "null");
        assertThat(send(unknown)).isEqualTo(204);
        assertThat(
                        send(
                                unknown.replace("\"e_13\"", "\"e_14\"")
                                        .replace("\"played\"", "\"unmatched\"")))
                .isEqualTo(204);
        assertThat(
                        send(
                                unknown.replace("\"e_13\"", "\"e_15\"")
                                        .replace("\"played\"", "\"unreported\"")
                                        .replace(
                                                "\"reason\": null", "\"reason\": \"unsupported\"")))
                .isEqualTo(204);
        assertThat(
                        db.queryForList(
                                "SELECT category FROM interpretation_playback_detail"
                                        + " WHERE room_id = 'r_1' AND delay_ms IS NULL AND hidden IS NULL"
                                        + " AND num_nulls(client, web_version, worker_version) = 3"
                                        + " ORDER BY event_id",
                                String.class))
                .containsExactly("clock_unsynced", "unmatched", "unreported");
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            quoteCharacter = '`',
            value = {
                "\"status\": \"played\"|\"status\": \"heard\"",
                "\"status\": \"played\"|\"status\": null",
                "\"reason\": null|\"reason\": \"no_record\"",
                "\"reason\": null|\"reason\": \"timeout\"",
                "\"status\": \"played\"|\"status\": \"not_played\"",
                "\"status\": \"played\"|\"status\": \"unmatched\"",
                "\"endpoint_ms\": 500|\"endpoint_ms\": -1",
                "\"output_ms\": 940|\"output_ms\": null",
                "\"output_ms\": 940|\"output_ms\": -1",
                "\"last_sound_ms\": 2460|\"last_sound_ms\": 1084",
                "\"first_sound_ms\": 1085|\"first_sound_ms\": null",
                "\"clock_error_ms\": 9|\"clock_error_ms\": -1",
                "\"forced_end\": false|\"forced_end\": null",
                "\"utterance_id\": \"u_1\"|\"utterance_id\": \" \"",
                "\"target_lang\": \"en\"|\"target_lang\": \"fr\"",
                // DB에 저장할 수 없는 글자를 500으로 돌려주면 워커가 묶음 전체를 계속 다시 보낸다.
                "\"client\": \"windows-chrome\"|\"client\": \"\\u0000\"",
                "\"web_version\": \"index-Ab12Cd34.js\"|\"web_version\": \"\\u0000\""
            })
    @DisplayName("값이 틀리거나 상태와 맞지 않는 재생 기록은 거절한다")
    void rejectsInvalidRecord(String valid, String invalid) throws Exception {
        assertThat(example()).contains(valid);
        assertThat(send(example().replace(valid, invalid))).isEqualTo(422);
        assertThat(count()).isZero();
    }

    @ParameterizedTest
    @CsvSource({
        "u_1",
        "3f9c2a7b10de4e5f8a6b7c8d9e0f1a2b",
        "windows-chrome",
        "index-Ab12Cd34.js",
        "3f9c2a7b10de"
    })
    @DisplayName("100자를 넘는 값이 든 재생 기록은 거절한다")
    void rejectsLongText(String value) throws Exception {
        var quoted = "\"" + value + "\"";
        assertThat(example()).contains(quoted);
        assertThat(send(example().replace(quoted, "\"" + "a".repeat(101) + "\""))).isEqualTo(422);
        assertThat(send(example().replace(quoted, "\"" + "a".repeat(100) + "\""))).isEqualTo(204);
        assertThat(count()).isEqualTo(1);
    }

    @Test
    @DisplayName("기록마다 한 칸에만 세고, 재지 못한 말의 지연은 비우며, 방을 지운 뒤에도 남는다")
    void countsEachCategoryOnce() {
        save("measured", PlaybackStatus.PLAYED, null, -50, 950, 50, false, true);
        save(
                "forced_end",
                PlaybackStatus.UNREPORTED,
                PlaybackReason.TIMEOUT,
                null,
                null,
                null,
                true,
                null);
        save(
                "unreported",
                PlaybackStatus.UNREPORTED,
                PlaybackReason.TIMEOUT,
                null,
                null,
                null,
                false,
                null);
        save(
                "not_played",
                PlaybackStatus.NOT_PLAYED,
                PlaybackReason.BLOCKED,
                -50,
                null,
                10,
                false,
                true);
        save("unmatched", PlaybackStatus.UNMATCHED, null, -50, null, 10, false, false);
        // 출력 장치의 시각을 믿을 수 없는 경우, 오차를 모르는 경우, 오차가 큰 경우
        save("clock_unsynced", PlaybackStatus.PLAYED, null, -50, null, 10, false, false);
        save("clock_unsynced", PlaybackStatus.PLAYED, null, -50, 950, null, false, false);
        save("clock_unsynced", PlaybackStatus.PLAYED, null, null, 950, 51, false, false);
        save("speech_end_unknown", PlaybackStatus.PLAYED, null, null, 950, 10, false, false);

        assertThat(
                        db.queryForList(
                                "SELECT category FROM interpretation_playback_detail"
                                        + " WHERE room_id = 'r_1' AND category <> utterance_id",
                                String.class))
                .isEmpty();
        assertThat(
                        db.queryForList(
                                "SELECT category FROM interpretation_playback_detail"
                                        + " WHERE room_id = 'r_1' AND delay_ms IS NOT NULL",
                                String.class))
                .containsExactly("measured");

        db.update("DELETE FROM rooms WHERE room_id = 'r_1'");
        var summary = summary();
        assertThat(summary)
                .containsEntry("source_lang", "ko")
                .containsEntry("target_lang", "en")
                .containsEntry("measured_count", 1L)
                .containsEntry("p50_ms", 1000)
                .containsEntry("p95_ms", 1000)
                .containsEntry("forced_end", 1L)
                .containsEntry("unreported", 1L)
                .containsEntry("not_played", 1L)
                .containsEntry("unmatched", 1L)
                .containsEntry("clock_unsynced", 3L)
                .containsEntry("speech_end_unknown", 1L)
                .containsEntry("hidden", 1L)
                .containsEntry("max_clock_error_ms", 50)
                .containsEntry("p95_confirmed", false)
                .containsEntry("client_list", "mac-safari,windows-chrome")
                .containsEntry("web_list", "index-1.js")
                .containsEntry("worker_list", "");
        // 모든 칸의 합이 받은 기록 수와 같아야 빠지거나 두 번 센 기록이 없다.
        assertThat(
                        db.queryForObject(
                                "SELECT measured_count + forced_end + unreported + not_played + unmatched"
                                        + " + clock_unsynced + speech_end_unknown"
                                        + " FROM interpretation_playback_summary WHERE room_id = 'r_1'",
                                Integer.class))
                .isEqualTo(count())
                .isEqualTo(9);
    }

    @Test
    @DisplayName("통역음을 내보냈는데 재생 기록이 없는 발화는 미보고로 한 번 센다")
    void countsMissingRecordAsUnreported() {
        saveQuality("lost", InterpretationResult.INTERPRETED);
        saveQuality("measured", InterpretationResult.INTERPRETED);
        saveQuality("original", InterpretationResult.ORIGINAL);
        // 아직 재생 중인 말은 기록이 오기 전이라 세지 않는다.
        saveQuality("playing", InterpretationResult.INTERPRETED);
        db.update(
                "UPDATE interpretation_quality SET speech_ended_at = now() WHERE utterance_id = 'playing'");
        // 청자가 둘이어도 기록이 있는 발화는 더하지 않는다.
        save("measured", PlaybackStatus.PLAYED, null, 0, 900, 10, false, false);
        save("measured", PlaybackStatus.PLAYED, null, 0, 1100, 10, false, false);

        assertThat(
                        db.queryForMap(
                                "SELECT * FROM interpretation_playback_detail"
                                        + " WHERE room_id = 'r_1' AND reason = 'no_record'"))
                .containsEntry("utterance_id", "lost")
                .containsEntry("status", "unreported")
                .containsEntry("category", "unreported")
                .containsEntry("delay_ms", null);
        assertThat(summary())
                .containsEntry("unreported", 1L)
                .containsEntry("measured_count", 2L)
                .containsEntry("p50_ms", 900)
                .containsEntry("p95_ms", 1100);
    }

    @ParameterizedTest
    // 아래에서 재지 못한 말을 하나 더한다. 40개 중 2개는 정확히 5%, 39개 중 2개는 5%를 넘는다.
    @CsvSource({"19, 0, false", "20, 0, true", "38, 1, true", "37, 1, false"})
    @DisplayName("끝까지 들린 시간은 따로 집계하고, 첫 소리만 들린 말이 5%를 넘으면 P95를 확정하지 않는다")
    void summarizesCompletion(int completed, int firstOnly, boolean confirmed) {
        saveQuality("measured", InterpretationResult.INTERPRETED);
        for (int n = 0; n < completed + firstOnly; n++) {
            save("measured", PlaybackStatus.PLAYED, null, -50, 950, 10, false, false);
            if (n < completed)
                db.update(
                        "UPDATE interpretation_playback SET last_sound_ms = ? WHERE event_id = ?",
                        2000 + n,
                        "e_" + n);
        }
        // 재지 못한 말의 끝은 집계에 넣지 않는다.
        save("clock_unsynced", PlaybackStatus.PLAYED, null, 0, 900, 51, false, false);
        db.update(
                "UPDATE interpretation_playback SET last_sound_ms = 9000 WHERE utterance_id = 'clock_unsynced'");

        var heard = quality.summarize("r_1").getFirst().playback();
        assertThat(heard.measuredCount()).isEqualTo(completed + firstOnly);
        assertThat(heard.firstSoundP50Ms()).isEqualTo(1000);
        assertThat(heard.completedCount()).isEqualTo(completed);
        assertThat(heard.completedP50Ms()).isEqualTo(2050 + (completed - 1) / 2);
        assertThat(heard.completedP95Ms()).isLessThan(2050 + completed);
        assertThat(heard.clockUnsynced()).isEqualTo(1);
        assertThat(heard.unreported()).isZero();
        assertThat(heard.completedP95Confirmed()).isEqualTo(confirmed);

        // 품질 기록이 사라져도 기기에서 잰 결과는 남는다.
        db.update("DELETE FROM interpretation_quality WHERE room_id = 'r_1'");
        var alone = quality.summarize("r_1").getFirst();
        assertThat(alone.interpreted()).isZero();
        assertThat(alone.playback()).isEqualTo(heard);
    }

    @ParameterizedTest
    @CsvSource({
        "19, unmatched, 0, false",
        "20, unmatched, 0, true",
        "20, unmatched, 1, true",
        // 40개 중 2개는 정확히 5%, 39개 중 2개는 5%를 넘는다.
        "38, unmatched, 2, true",
        "37, unmatched, 2, false",
        "20, unreported, 2, false",
        "20, clock_unsynced, 2, false",
        "20, speech_end_unknown, 2, false",
        // 들리지 않은 말과 중간에 끊은 말은 재지 못한 것이 아니라서 비율에 넣지 않는다.
        "20, not_played, 2, true",
        "20, forced_end, 2, true"
    })
    @DisplayName("표본이 20개보다 적거나 재지 못한 말이 5%를 넘으면 P95를 확정하지 않는다")
    void confirmsP95(int measured, String category, int others, boolean confirmed) {
        for (int n = 0; n < measured; n++)
            save("measured", PlaybackStatus.PLAYED, null, 0, 900, 10, false, false);
        for (int n = 0; n < others; n++) {
            switch (category) {
                case "unmatched" ->
                        save(category, PlaybackStatus.UNMATCHED, null, 0, null, 10, false, false);
                case "unreported" ->
                        save(
                                category,
                                PlaybackStatus.UNREPORTED,
                                PlaybackReason.CLOSED,
                                null,
                                null,
                                null,
                                false,
                                null);
                case "clock_unsynced" ->
                        save(category, PlaybackStatus.PLAYED, null, 0, 900, 51, false, false);
                case "speech_end_unknown" ->
                        save(category, PlaybackStatus.PLAYED, null, null, 900, 10, false, false);
                case "not_played" ->
                        save(
                                category,
                                PlaybackStatus.NOT_PLAYED,
                                PlaybackReason.MUTED,
                                0,
                                null,
                                10,
                                false,
                                false);
                default -> save(category, PlaybackStatus.PLAYED, null, 0, 900, 10, true, false);
            }
        }
        assertThat(summary())
                .containsEntry("measured_count", (long) measured)
                .containsEntry("p95_confirmed", confirmed);
    }

    /** 발화 ID에 들어가야 할 칸의 이름을 적어 뷰가 고른 칸과 바로 비교한다. */
    private void save(
            String category,
            PlaybackStatus status,
            @Nullable PlaybackReason reason,
            @Nullable Integer speechEnd,
            @Nullable Integer firstSound,
            @Nullable Integer clockError,
            boolean forcedEnd,
            @Nullable Boolean hidden) {
        var number = count();
        playback.save(
                new PlaybackRecordedEvent(
                        "e_" + number,
                        "r_1",
                        OUTPUT.plusSeconds(number),
                        new PlaybackRecordedData(
                                category,
                                "listener",
                                Lang.KO,
                                Lang.EN,
                                status,
                                reason,
                                speechEnd,
                                500,
                                800,
                                firstSound,
                                null,
                                clockError,
                                forcedEnd,
                                hidden,
                                number % 2 == 0 ? "windows-chrome" : "mac-safari",
                                number == 0 ? "index-1.js" : null,
                                null)));
    }

    private void saveQuality(String utterance, InterpretationResult result) {
        quality.save(
                new QualityRecordedEvent(
                        "q_" + utterance,
                        "r_1",
                        OUTPUT,
                        new QualityRecordedData(
                                utterance,
                                Lang.KO,
                                Lang.EN,
                                OUTPUT.minusMillis(800),
                                OUTPUT.minusMillis(300),
                                new StageDurations(100, 100, 100),
                                800,
                                result,
                                null,
                                2400,
                                null)));
    }
}
