package com.pingpong.api.translation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomSessionRegistry;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "VOICE_CLONE_WORKER_TOKEN=" + UtteranceCheckTests.WORKER)
class UtteranceCheckTests {

    static final String WORKER = "local-only-utterance-check-test-token";
    private static final String ROOM = "r_39";
    private static final RoomParticipant SPEAKER = new RoomParticipant(ROOM, "p_39");
    private static final String KEY = "room:r_39:utterance:u_9";
    private static final UtteranceCheck CHECK =
            new UtteranceCheck(
                    "u_9",
                    Lang.ZH,
                    Lang.KO,
                    "쟤 개피야",
                    "쟤는 개의 피야",
                    Instant.parse("2026-12-24T03:30:00.950Z"),
                    List.of(new UtteranceCheck.Term("개피", List.of("체력이 거의 없음", "개의 피"))));

    @Autowired JdbcTemplate db;
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;
    @Autowired RoomTokenService tokens;
    @Autowired RoomSessionRegistry sessions;
    @Autowired RecentUtterances utterances;
    @Autowired AiQuota quota;
    @MockitoBean UtteranceChecker checker;
    @LocalServerPort int port;

    private final List<WebSocketSession> screens = new ArrayList<>();
    private String speakerToken;
    private String listenerToken;

    @BeforeEach
    void openRoom() {
        db.update(
                "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES (?, '테스트 방', 'pubg', 4, 'private')",
                ROOM);
        db.update(
                """
                INSERT INTO users (user_id, nickname, tag, ai_processing_consent,
                    ai_processing_changed_at, ai_processing_version)
                VALUES ('u_39', '화자', '0039', true, now() - interval '1 hour', 'account-v6')
                """);
        join("p_39", "u_39", null, 1, "ko");
        join("p_40", null, "g_40", 2, "zh");
        speakerToken = tokens.issueTokens(ROOM, "p_39").roomToken();
        listenerToken = tokens.issueTokens(ROOM, "p_40").roomToken();
        when(checker.check(any(), eq(Lang.ZH), eq("pubg"))).thenReturn(CHECK);
    }

    private void join(String id, String userId, String guestId, int number, String lang) {
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, user_id, guest_id, number, nickname, is_host,
                    speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                    ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, ?, '플레이어', ?, ?, ?, true, false, false, true, false)
                """,
                id,
                ROOM,
                userId,
                guestId,
                number,
                number == 1,
                lang,
                lang);
    }

    @AfterEach
    void closeRoom() {
        screens.forEach(sessions::unregister);
        tokens.revoke(ROOM, "p_39");
        tokens.revoke(ROOM, "p_40");
        tokens.revoke(ROOM, "p_41");
        redis.delete(redis.keys("room:r_39:*"));
        redis.delete(redis.keys("ai_usage:*"));
        db.update("DELETE FROM consent_history WHERE room_id = ?", ROOM);
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM users WHERE user_id = 'u_39'");
    }

    private HttpResponse<String> post(String path, String token, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        // 기본값(HTTP/2)은 첫 요청에 Upgrade 헤더를 붙인다. 이 헤더 뒤의 본문을 버리는 보안 프로그램이 있어 HTTP/1.1 로 고정한다.
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private HttpResponse<String> report() throws Exception {
        return report(listenerToken);
    }

    private HttpResponse<String> report(String token) throws Exception {
        return post("/api/v1/rooms/r_39/utterances/u_9/reports", token, "");
    }

    /** 워커가 방금 보낸 이벤트. */
    private static String finalized(Instant startedAt) throws IOException {
        return Files.readString(Path.of("../contracts/internal/utterance.finalized.json"))
                .replace("\"r_1\"", "\"r_39\"")
                .replace("\"p_1\"", "\"p_39\"")
                .replace("\"p_3\"", "\"p_40\"")
                .replace("2026-12-24T02:59:58.200Z", startedAt.toString())
                .replace("2026-12-24T03:00:00.950Z", Instant.now().toString());
    }

    private void keep(Instant at) {
        keep(at.minusSeconds(2), at);
    }

    private void keep(Instant startedAt, Instant at) {
        utterances.keep(
                SPEAKER,
                "u_9",
                Lang.KO,
                "쟤 개피야",
                Map.of(Lang.EN, "He is dog blood", Lang.ZH, "他是狗血"),
                Map.of("p_40", Lang.ZH, "p_41", Lang.JA),
                startedAt,
                at);
    }

    private LinkedBlockingQueue<String> listen(String participantId, String token)
            throws Exception {
        var received = new LinkedBlockingQueue<String>();
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("ws_" + participantId);
        when(session.isOpen()).thenReturn(true);
        when(session.getAttributes())
                .thenReturn(Map.of("roomTokenHash", RoomTokenService.hash(token)));
        doAnswer(call -> received.add(((TextMessage) call.getArgument(0)).getPayload()))
                .when(session)
                .sendMessage(any());
        sessions.register(new RoomParticipant(ROOM, participantId), session);
        screens.add(session);
        return received;
    }

    @Test
    @DisplayName("워커가 보낸 말을 청자가 확인 요청하면 화자에게만 역번역을 보내고, 다시 눌러도 AI 를 또 부르지 않는다")
    void reportsOnlyToSpeaker() throws Exception {
        var speaker = listen("p_39", speakerToken);
        var listener = listen("p_40", listenerToken);
        var event = finalized(Instant.now().minusSeconds(2));
        assertThat(post("/internal/ai-events", WORKER, event).statusCode()).isEqualTo(204);
        assertThat(redis.getExpire(KEY)).isBetween(1790L, 1800L);

        var response = report();
        assertThat(response.statusCode()).isEqualTo(204);
        assertThat(response.body()).isEmpty();
        assertThat(report().statusCode()).isEqualTo(204);

        var expected =
                json.readTree(
                        Files.readString(
                                Path.of("../contracts/websocket/utterance.reported.json")));
        assertThat(speaker)
                .hasSize(2)
                .allSatisfy(it -> assertThat(json.readTree(it)).isEqualTo(expected));
        assertThat(listener).isEmpty();
        verify(checker, times(1)).check(any(), any(), any());
        // 결과를 함께 저장해도 보관 시간이 늘지 않는다.
        assertThat(redis.getExpire(KEY)).isBetween(1780L, 1800L);
    }

    @Test
    @DisplayName("늦게 도착한 말은 남은 시간만 두고, 30분이 지난 말은 두지 않는다")
    void countsFromTheUtterance() {
        keep(Instant.now().minus(Duration.ofMinutes(31)));
        assertThat(redis.hasKey(KEY)).isFalse();

        keep(Instant.now().minus(Duration.ofMinutes(20)));
        assertThat(redis.getExpire(KEY)).isBetween(590L, 600L);

        // 워커의 시계가 빨라도 30분을 넘기지 않는다.
        redis.delete(KEY);
        keep(Instant.now().plus(Duration.ofHours(1)));
        assertThat(redis.getExpire(KEY)).isBetween(1790L, 1800L);
    }

    @Test
    @DisplayName("나간 사람의 말과 회원이 지금 안내에 동의하기 전에 한 말은 보관하지 않는다")
    void keepsOnlyWithConsent() throws Exception {
        // 이전 버전의 서버는 안내 버전을 남기지 않고 동의만 저장한다.
        db.update("UPDATE users SET ai_processing_version = NULL WHERE user_id = 'u_39'");
        keep(Instant.now());
        assertThat(redis.hasKey(KEY)).isFalse();

        // 다시 동의한 뒤에 도착했어도 동의하기 전에 한 말이다.
        db.update(
                "UPDATE users SET ai_processing_version = 'account-v6', ai_processing_changed_at = now() - interval '10 minutes' WHERE user_id = 'u_39'");
        keep(Instant.now().minus(Duration.ofMinutes(20)));
        assertThat(redis.hasKey(KEY)).isFalse();
        keep(Instant.now());
        assertThat(redis.hasKey(KEY)).isTrue();
        utterances.forget(SPEAKER);

        // 말을 시작한 뒤 번역이 끝나기 전에 동의했다.
        db.update(
                "UPDATE users SET ai_processing_changed_at = now() - interval '1 second' WHERE user_id = 'u_39'");
        var event = finalized(Instant.now().minusSeconds(3));
        assertThat(post("/internal/ai-events", WORKER, event).statusCode()).isEqualTo(204);
        assertThat(redis.hasKey(KEY)).isFalse();

        // 같은 말인데 워커의 시계가 1분 빠르다.
        keep(Instant.now().plusSeconds(57), Instant.now().plusSeconds(60));
        assertThat(redis.hasKey(KEY)).isFalse();

        db.update(
                "UPDATE users SET ai_processing_changed_at = now() - interval '10 minutes' WHERE user_id = 'u_39'");
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_39'");
        keep(Instant.now());
        assertThat(redis.hasKey(KEY)).isFalse();
    }

    @Test
    @DisplayName("보관을 알리기 전에 들어온 게스트의 말은 보관하지 않는다")
    void keepsGuestsOnlyWithCurrentNotice() {
        var guest = new RoomParticipant(ROOM, "p_40");
        agree("p_40", "room-entry-v2");
        utterances.keep(
                guest,
                "u_9",
                Lang.ZH,
                "他残血",
                Map.of(Lang.KO, "개피야"),
                Map.of("p_39", Lang.KO),
                Instant.now(),
                Instant.now());
        assertThat(redis.hasKey(KEY)).isFalse();

        agree("p_40", "room-entry-v6");
        utterances.keep(
                guest,
                "u_9",
                Lang.ZH,
                "他残血",
                Map.of(Lang.KO, "개피야"),
                Map.of("p_39", Lang.KO),
                Instant.now(),
                Instant.now());
        assertThat(redis.hasKey(KEY)).isTrue();
    }

    private void agree(String participantId, String version) {
        db.update(
                """
                INSERT INTO consent_history (event_id, actor_id, room_id, action, notice_version,
                    ai_processing, voice_sample, transcript, expires_at, recorded_at)
                VALUES (gen_random_uuid(), ?, ?, 'SPEAK', ?, true, false, false,
                    now() + interval '23 hours', now() - interval '1 hour')
                """,
                participantId,
                ROOM,
                version);
    }

    @Test
    @DisplayName("퇴장을 정리하기 전이라도 나간 사람의 말은 AI 로 보내지 않는다")
    void sendsNothingAfterSpeakerLeft() throws Exception {
        keep(Instant.now());
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_39'");

        assertThat(report().statusCode()).isEqualTo(410);
        verifyNoInteractions(checker);
    }

    @Test
    @DisplayName("AI 를 기다리는 사이 화자가 나가면 만든 결과를 보내지 않는다")
    void dropsResultWhenSpeakerLeavesMeanwhile() throws Exception {
        var speaker = listen("p_39", speakerToken);
        keep(Instant.now());
        when(checker.check(any(), eq(Lang.ZH), eq("pubg")))
                .thenAnswer(call -> {
                    utterances.forget(SPEAKER);
                    return CHECK;
                });

        assertThat(report().statusCode()).isEqualTo(410);
        assertThat(speaker).isEmpty();
    }

    @Test
    @DisplayName("AI 를 기다리는 사이 화자가 나갔으면 글을 지우기 전이라도 결과를 저장하거나 보내지 않는다")
    void dropsResultBeforeCleanup() throws Exception {
        var speaker = listen("p_39", speakerToken);
        keep(Instant.now());
        when(checker.check(any(), eq(Lang.ZH), eq("pubg")))
                .thenAnswer(call -> {
                    db.update(
                            "UPDATE participants SET left_at = now() WHERE participant_id = 'p_39'");
                    return CHECK;
                });

        assertThat(report().statusCode()).isEqualTo(410);
        assertThat(speaker).isEmpty();
        assertThat(utterances.find(ROOM, "u_9").orElseThrow().checks()).isEmpty();
    }

    @Test
    @DisplayName("워커가 같은 말을 다시 보내도 만들어 둔 확인 결과가 남는다")
    void keepsCheckWhenSentAgain() throws Exception {
        keep(Instant.now());
        assertThat(report().statusCode()).isEqualTo(204);
        keep(Instant.now());

        assertThat(report().statusCode()).isEqualTo(204);
        verify(checker, times(1)).check(any(), any(), any());
    }

    @Test
    @DisplayName("화자가 나가면 30분이 되기 전에도 지우고, 그사이 만든 결과가 지운 말을 되살리지 않는다")
    void forgetsWhenSpeakerLeaves() throws Exception {
        keep(Instant.now());
        var utterance = utterances.find(ROOM, "u_9").orElseThrow();

        utterances.forget(SPEAKER);
        utterances.addCheck(ROOM, utterance, CHECK);

        assertThat(redis.keys("room:r_39:utterance*")).isEmpty();
        var response = report();
        assertThat(response.statusCode()).isEqualTo(410);
        assertThat(json.readTree(response.body()).required("code").stringValue())
                .isEqualTo("UTTERANCE_EXPIRED");
        verifyNoInteractions(checker);
    }

    @Test
    @DisplayName("통역으로 듣지 않은 사람이 요청하거나 들은 언어의 번역문이 없으면 410으로 알린다")
    void rejectsWhoDidNotHear() throws Exception {
        keep(Instant.now());
        assertThat(report(speakerToken).statusCode()).isEqualTo(410);

        join("p_41", null, "g_41", 3, "ja");
        var token = tokens.issueTokens(ROOM, "p_41").roomToken();
        assertThat(report(token).statusCode()).isEqualTo(410);
        verifyNoInteractions(checker);
    }

    @Test
    @DisplayName("통화 중에 듣는 언어를 바꿔도 그 말을 들은 언어로 확인한다")
    void usesTheLanguageHeard() throws Exception {
        keep(Instant.now());
        db.update("UPDATE participants SET listen_lang = 'en' WHERE participant_id = 'p_40'");

        assertThat(report().statusCode()).isEqualTo(204);
        verify(checker).check(any(), eq(Lang.ZH), eq("pubg"));
    }

    @Test
    @DisplayName("역번역에 실패하면 화자에게 보내지 않고, 다시 눌러 받을 수 있다")
    void retriesAfterFailure() throws Exception {
        var speaker = listen("p_39", speakerToken);
        keep(Instant.now());
        when(checker.check(any(), eq(Lang.ZH), eq("pubg")))
                .thenThrow(new ApiException(ErrorCode.AI_FAILED))
                .thenReturn(CHECK);

        assertThat(report().statusCode()).isEqualTo(502);
        assertThat(speaker).isEmpty();
        assertThat(report().statusCode()).isEqualTo(204);
        assertThat(speaker).hasSize(1);
    }

    @Test
    @DisplayName("요청한 사람의 하루 횟수를 다 쓰면 AI 를 부르지 않는다")
    void limitsPerDay() throws Exception {
        keep(Instant.now());
        for (var used = 0; used < 100; used++) quota.use("g_40");

        assertThat(report().statusCode()).isEqualTo(429);
        verifyNoInteractions(checker);
    }
}
