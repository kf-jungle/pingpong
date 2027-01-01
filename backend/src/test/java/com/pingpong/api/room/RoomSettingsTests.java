package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.UpdateInterpretationSettingsRequest;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomSessionRegistry;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class RoomSettingsTests {
    private static final String ROOM = "settings_test";
    private static final String STATE = "room:settings_test:state";
    private static final RoomParticipant ME = new RoomParticipant(ROOM, "p_1");
    private static final RoomParticipant FRIEND = new RoomParticipant(ROOM, "p_2");

    @LocalServerPort int port;
    @Autowired RoomSettingsService service;
    @Autowired RoomStateService states;
    @Autowired RoomRepository rooms;
    @Autowired RoomTokenService tokens;
    @Autowired RoomSessionRegistry sessions;
    @Autowired StringRedisTemplate redis;
    @Autowired JdbcTemplate db;
    @Autowired TransactionTemplate tx;
    @Autowired JsonMapper json;

    private final LinkedBlockingQueue<JsonNode> events = new LinkedBlockingQueue<>();
    private final List<WebSocketSession> screens = new ArrayList<>();
    private RedisMessageListenerContainer worker;
    private String token;

    @BeforeEach
    void openRoom() {
        db.update(
                "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES (?, '테스트', 'pubg', 4, 'private')",
                ROOM);
        tx.executeWithoutResult(status -> {
            states.onRoomCreated(ROOM, "pubg", null);
            join(ME, 1, "플레이어1", "ko");
        });
        tx.executeWithoutResult(status -> join(FRIEND, 2, "Player2", "en"));
        token = tokens.issueTokens(ROOM, ME.participantId()).roomToken();
        worker = new RedisMessageListenerContainer();
        worker.setConnectionFactory(redis.getRequiredConnectionFactory());
        worker.addMessageListener(
                (message, pattern) -> events.add(json.readTree(message.getBody())),
                new ChannelTopic("room:" + ROOM));
        worker.afterPropertiesSet();
        worker.start();
    }

    private void join(RoomParticipant participant, int number, String nickname, String lang) {
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, guest_id, number, nickname, is_host,
                    speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                    ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, true, false, false, true, true)
                """,
                participant.participantId(),
                ROOM,
                "settings_g" + number,
                number,
                nickname,
                number == 1,
                lang,
                lang);
        states.onParticipantJoined(ROOM, participant.participantId());
    }

    @AfterEach
    void closeRoom() throws Exception {
        worker.destroy();
        screens.forEach(sessions::unregister);
        tokens.revoke(ROOM, ME.participantId());
        tokens.revoke(ROOM, FRIEND.participantId());
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        redis.delete(List.of(STATE, "room:" + ROOM + ":glossary:v1"));
    }

    private JsonNode example(String name) throws Exception {
        return json.readTree(Files.readString(Path.of("../contracts/" + name + ".json")));
    }

    private HttpResponse<String> patch(String token, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/rooms/"
                                                + ROOM
                                                + "/participants/me/settings"))
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + token)
                        .method("PATCH", HttpRequest.BodyPublishers.ofString(body))
                        .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private void assertRejected(HttpResponse<String> response, int status, String code) {
        assertThat(response.statusCode()).isEqualTo(status);
        assertThat(json.readTree(response.body()).required("code").asString()).isEqualTo(code);
    }

    private JsonNode state() {
        return json.readTree(redis.opsForValue().get(STATE));
    }

    /** 워커가 읽는 언어와 통역 여부를 DB에 저장된 값과 같은 모양으로 꺼낸다. */
    private List<String> published() {
        return state().required("participants").values().stream()
                .map(p ->
                        String.join(
                                " ",
                                p.required("participant_id").asString(),
                                p.required("speak_lang").asString(),
                                p.required("listen_lang").asString(),
                                p.required("interpretation_on").asString()))
                .toList();
    }

    private List<String> saved() {
        return db.queryForList(
                """
                SELECT concat_ws(' ', participant_id, speak_lang, listen_lang, interpretation_on::text)
                FROM participants WHERE room_id = ? AND left_at IS NULL ORDER BY number
                """,
                String.class,
                ROOM);
    }

    @Test
    @DisplayName("예시 요청을 저장하고 예시와 같은 응답과 워커 알림을 보내며 다른 참여자는 그대로 둔다")
    void followsContract() throws Exception {
        var friend = state().at("/participants/1");

        var response = patch(token, example("room/settings.request").toString());

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(json.readTree(response.body())).isEqualTo(example("room/settings.response"));
        assertThat(events.poll(3, TimeUnit.SECONDS)).isEqualTo(example("redis/settings.updated"));
        assertThat(state().required("version").intValue()).isEqualTo(3);
        assertThat(state().at("/participants/1")).isEqualTo(friend);
        assertThat(published())
                .isEqualTo(saved())
                .containsExactly("p_1 ko ja true", "p_2 en en true");
    }

    @Test
    @DisplayName("보내지 않은 설정은 유지하고 워커에는 바뀐 설정만 알린다")
    void keepsOmittedFields() throws Exception {
        assertThat(patch(token, "{\"interpretation_on\":false}").statusCode()).isEqualTo(200);
        assertThat(events.poll(3, TimeUnit.SECONDS).required("data"))
                .isEqualTo(
                        json.readTree(
                                """
                                {"participant_id":"p_1","interpretation_on":false}
                                """));

        // 이미 꺼 둔 통역은 다시 보내도 바뀐 것이 아니다.
        assertThat(
                        patch(
                                        token,
                                        """
                                        {"speak_lang":"zh","listen_lang":"en","interpretation_on":false}
                                        """)
                                .statusCode())
                .isEqualTo(200);
        assertThat(events.poll(3, TimeUnit.SECONDS).required("data"))
                .isEqualTo(
                        json.readTree(
                                """
                                {"participant_id":"p_1","speak_lang":"zh","listen_lang":"en"}
                                """));
        assertThat(published())
                .isEqualTo(saved())
                .containsExactly("p_1 zh en false", "p_2 en en true");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "{\"listen_lang\":null}",
                "{\"voice_clone_on\":true}",
                "{\"listen_lang\":\"fr\"}",
                "{\"interpretation_on\":\"아니요\"}"
            })
    @DisplayName("바꿀 설정이 없거나 지원하지 않는 값이면 거절하고 기존 설정을 유지한다")
    void rejectsInvalidRequest(String body) throws Exception {
        var before = state();
        assertRejected(patch(token, body), 422, "INVALID_REQUEST");
        assertThat(state()).isEqualTo(before);
        assertThat(saved()).containsExactly("p_1 ko ko true", "p_2 en en true");
    }

    @Test
    @DisplayName("다른 방 토큰, 교체된 토큰, 퇴장한 참여자의 변경은 저장도 알림도 남기지 않는다")
    void rejectsUnauthorizedChange() throws Exception {
        String body = "{\"listen_lang\":\"ja\"}";
        var before = state();
        var other = tokens.issueTokens("settings_other", "p_9").roomToken();
        try {
            assertRejected(patch(other, body), 403, "FORBIDDEN");
        } finally {
            tokens.revoke("settings_other", "p_9");
        }

        // 인증을 통과한 뒤 다른 탭으로 복귀해 토큰이 바뀐 상황이다.
        String old = token;
        token = tokens.issueTokens(ROOM, ME.participantId()).roomToken();
        var request = new UpdateInterpretationSettingsRequest(null, Lang.JA, null);
        var denied = assertThrows(ApiException.class, () -> service.update(ME, request, old));
        assertThat(denied.errorCode()).isEqualTo(ErrorCode.ROOM_TOKEN_INVALID);
        assertThat(saved()).containsExactly("p_1 ko ko true", "p_2 en en true");

        // 퇴장은 확정됐지만 토큰 폐기에는 실패한 상황이다.
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_1'");
        assertRejected(patch(token, body), 401, "ROOM_TOKEN_INVALID");
        assertThat(state()).isEqualTo(before);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("같은 값을 다시 저장하면 알리지 않고, 놓친 변경이 있을 때만 워커 상태를 맞춘다")
    void publishesOnlyDifferences() throws Exception {
        String body = "{\"speak_lang\":\"ko\",\"listen_lang\":\"ko\"}";
        var before = state();
        assertThat(patch(token, body).statusCode()).isEqualTo(200);
        assertThat(state()).isEqualTo(before);

        // 앞선 공개가 재시도 한도까지 실패해 워커만 이전 언어를 보고 있는 상황이다.
        var stale = (ObjectNode) state();
        ((ObjectNode) stale.at("/participants/0")).put("listen_lang", "en");
        redis.opsForValue().set(STATE, json.writeValueAsString(stale));
        assertThat(patch(token, body).statusCode()).isEqualTo(200);
        assertThat(published()).isEqualTo(saved());
        assertThat(events.poll(3, TimeUnit.SECONDS).required("data").required("listen_lang"))
                .isEqualTo(json.readTree("\"ko\""));
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("언어를 바꿔도 따로 동기화하는 목소리 복제와 기록 동의는 덮어쓰지 않는다")
    void keepsVoiceAndConsent() throws Exception {
        // DB에는 켜졌지만 복제와 동의 담당 기능이 아직 워커에 공개하지 않은 상태다.
        db.update(
                """
                UPDATE participants SET voice_clone_on = true, voice_sample_id = 'vs1', transcript_consent = true
                WHERE participant_id = 'p_1'
                """);
        var response = patch(token, "{\"listen_lang\":\"ja\"}");
        assertThat(json.readTree(response.body()).required("voice_clone_on").booleanValue())
                .isTrue();
        var me = state().at("/participants/0");
        assertThat(me.required("listen_lang").asString()).isEqualTo("ja");
        assertThat(me.required("voice_clone_on").booleanValue()).isFalse();
        assertThat(me.required("voice_sample_id").isNull()).isTrue();
        assertThat(me.required("transcript_consent").booleanValue()).isFalse();
        assertThat(
                        db.queryForObject(
                                """
                                SELECT voice_clone_on AND voice_sample_id = 'vs1' AND transcript_consent
                                FROM participants WHERE participant_id = 'p_1'
                                """,
                                Boolean.class))
                .isTrue();
    }

    @RepeatedTest(5)
    @DisplayName("같은 사람의 여러 변경과 다른 사람의 변경·퇴장이 겹쳐도 워커 상태는 DB와 같다")
    void convergesUnderConcurrency() throws Exception {
        String friendToken = tokens.issueTokens(ROOM, FRIEND.participantId()).roomToken();
        var requests = new ArrayList<Callable<Integer>>();
        for (String body :
                List.of(
                        "{\"listen_lang\":\"ja\"}",
                        "{\"listen_lang\":\"zh\"}",
                        "{\"speak_lang\":\"en\"}",
                        "{\"interpretation_on\":false}")) {
            requests.add(() -> patch(token, body).statusCode());
        }
        requests.add(() -> patch(friendToken, "{\"listen_lang\":\"ko\"}").statusCode());
        requests.add(() -> {
            // 실제 퇴장과 같은 순서로 방을 먼저 잠근다.
            tx.executeWithoutResult(status -> {
                rooms.room(ROOM, true);
                rooms.markLeft(FRIEND, false);
                states.onParticipantLeft(ROOM, false);
            });
            return 200;
        });
        var start = new CyclicBarrier(requests.size());
        try (var pool = Executors.newFixedThreadPool(requests.size())) {
            var results = new ArrayList<Future<Integer>>();
            for (var request : requests) {
                results.add(
                        pool.submit(() -> {
                            start.await(5, TimeUnit.SECONDS);
                            return request.call();
                        }));
            }
            for (int i = 0; i < results.size(); i++) {
                int status = results.get(i).get(20, TimeUnit.SECONDS);
                // 퇴장이 먼저 확정됐으면 나간 사람의 변경만 거절된다.
                if (i == 4) assertThat(status).isIn(200, 401);
                else assertThat(status).isEqualTo(200);
            }
        }
        assertThat(saved()).hasSize(1);
        assertThat(saved().getFirst()).matches("p_1 en (ja|zh) false");
        assertThat(published()).isEqualTo(saved());
    }

    @Test
    @DisplayName("워커 상태를 공개하지 못해도 설정은 저장되고 Redis 복구 뒤 요청 없이 맞춰진다")
    void catchesUpAfterRedisRecovery() {
        String before = redis.opsForValue().get(STATE);
        tx.executeWithoutResult(status -> {
            service.update(
                    ME, new UpdateInterpretationSettingsRequest(null, Lang.JA, false), token);
            // 이 방의 키에만 다른 타입을 넣어 커밋 직후 공개를 실패시킨다.
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            redis.delete(STATE);
                            redis.opsForList().rightPush(STATE, "unavailable");
                        }
                    });
        });
        assertThat(redis.opsForList().size(STATE)).isOne();
        assertThat(saved()).containsExactly("p_1 ko ja false", "p_2 en en true");

        redis.opsForValue().set(STATE, before);
        await().atMost(5, TimeUnit.SECONDS)
                .untilAsserted(() -> assertThat(published()).isEqualTo(saved()));
    }

    private WebSocketSession openScreen() {
        var screen = mock(WebSocketSession.class);
        when(screen.getId()).thenReturn("settings_screen" + screens.size());
        when(screen.isOpen()).thenReturn(true);
        when(screen.getAttributes())
                .thenReturn(Map.of("roomTokenHash", RoomTokenService.hash(token)));
        sessions.register(ME, screen);
        screens.add(screen);
        return screen;
    }

    @Test
    @DisplayName("발화 언어가 실제로 바뀔 때만 워커 상태를 공개한 뒤 방 화면에 알린다")
    void notifiesRoomOnSpeakLangChange() throws Exception {
        var received = new LinkedBlockingQueue<JsonNode>();
        var workerStates = new LinkedBlockingQueue<String>();
        var screen = openScreen();
        doAnswer(
                        call -> {
                            workerStates.add(published().get(1));
                            TextMessage message = call.getArgument(0);
                            return received.add(json.readTree(message.getPayload()));
                        })
                .when(screen)
                .sendMessage(any());
        String friendToken = tokens.issueTokens(ROOM, FRIEND.participantId()).roomToken();

        assertThat(patch(friendToken, "{\"speak_lang\":\"ko\"}").statusCode()).isEqualTo(200);
        assertThat(received.poll(3, TimeUnit.SECONDS))
                .isEqualTo(example("websocket/participant.updated"));
        assertThat(workerStates.poll()).isEqualTo("p_2 ko en true");

        // 듣는 언어와 통역 여부는 본인만 쓰는 설정이라 다른 사람에게 알리지 않는다.
        assertThat(
                        patch(
                                        friendToken,
                                        """
                                        {"speak_lang":"ko","listen_lang":"ja","interpretation_on":false}
                                        """)
                                .statusCode())
                .isEqualTo(200);
        assertThat(received).isEmpty();
    }

    @Test
    @DisplayName("화면 알림 전송이 실패해도 저장된 설정을 그대로 응답한다")
    void savesWhenScreenIsBroken() throws Exception {
        var screen = openScreen();
        doThrow(new IllegalStateException("closed")).when(screen).sendMessage(any());
        assertThat(patch(token, "{\"speak_lang\":\"en\"}").statusCode()).isEqualTo(200);
        verify(screen).sendMessage(any());
        assertThat(published()).isEqualTo(saved()).contains("p_1 en ko true");
    }
}
