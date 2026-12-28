package com.pingpong.api.websocket;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.InterpretationStage;
import com.pingpong.api.call.InterpretationState;
import com.pingpong.api.call.InterpretationStatus;
import com.pingpong.api.call.VoiceCloneState;
import com.pingpong.api.call.VoiceCloneStatus;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.room.PermissionScope;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomPermissions;
import com.pingpong.api.room.RoomResponse;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "pingpong.websocket.ping-interval=200ms")
@Sql(
        statements = {
            "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES ('r_7', '에란겔 스쿼드', 'pubg', 4, 'private')",
            "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES ('r_9', '다른 방', 'pubg', 4, 'private')"
        })
@Sql(
        executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD,
        statements = {
            "DELETE FROM participants WHERE room_id IN ('r_7', 'r_9')",
            "DELETE FROM rooms WHERE room_id IN ('r_7', 'r_9')"
        })
class RoomWebSocketTests {

    private static final Path CONTRACTS = Path.of("../contracts/websocket");

    @Autowired JdbcTemplate db;
    @Autowired RoomTokenService roomTokens;
    @Autowired RoomEventPublisher publisher;
    @Autowired RoomSessionRegistry registry;
    @Autowired JsonMapper json;
    @LocalServerPort int port;

    @Test
    @DisplayName("유효한 방 토큰으로 첫 메시지 인증에 성공하고 방 이벤트를 수신한 뒤 연결 종료 시 세션이 정리된다")
    void authenticatesWithValidRoomTokenAndCleansUpOnClose() throws Exception {
        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        var token = roomTokens.issueTokens("r_7", "p_1").roomToken();

        var client = connect("r_7");
        sendAuth(client, token);

        var ok = client.awaitJson();
        assertThat(ok).isEqualTo(loadContract("auth.ok.json"));
        assertThat(registry.activeSessionCount("r_7")).isEqualTo(1);

        publisher.publishParticipantJoined(
                "r_7", new RoomParticipantResponse("p_2", 2, "Player2", Lang.EN), 2);
        assertThat(client.awaitJson()).isEqualTo(loadContract("participant.joined.json"));

        publisher.publishParticipantUpdated(
                "r_7", new RoomParticipantResponse("p_2", 2, "Player2", Lang.KO), 2);
        assertThat(client.awaitJson()).isEqualTo(loadContract("participant.updated.json"));

        publisher.publishRoomUpdated(
                "r_7",
                new RoomResponse(
                        "에란겔 스쿼드",
                        "pubg",
                        "erangel",
                        4,
                        Visibility.PRIVATE,
                        new RoomPermissions(PermissionScope.HOST, PermissionScope.ALL),
                        "p_2"));
        assertThat(client.awaitJson()).isEqualTo(loadContract("room.updated.json"));

        client.close();
        waitUntil(() -> registry.activeSessionCount("r_7") == 0);
    }

    @Test
    @DisplayName("이벤트가 없는 방에도 ping 제어 프레임을 주기적으로 보내고 같은 연결로 다음 이벤트를 전달한다")
    void keepsIdleConnectionAlive() throws Exception {
        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        var client = connect("r_7");
        try {
            sendAuth(client, roomTokens.issueTokens("r_7", "p_1").roomToken());
            assertThat(client.awaitJson()).isEqualTo(loadContract("auth.ok.json"));
            assertThat(client.pings.await(3, TimeUnit.SECONDS)).isTrue();

            publisher.publishParticipantJoined(
                    "r_7", new RoomParticipantResponse("p_2", 2, "Player2", Lang.EN), 2);
            assertThat(client.awaitJson()).isEqualTo(loadContract("participant.joined.json"));
        } finally {
            client.close();
        }
        waitUntil(() -> registry.activeSessionCount("r_7") == 0);
    }

    @Test
    @DisplayName("위조되거나 회수된 만료 토큰은 ROOM_TOKEN_INVALID와 4401로 거부한다")
    void rejectsInvalidAndRevokedTokens() throws Exception {
        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        var revoked = roomTokens.issueTokens("r_7", "p_1").roomToken();
        roomTokens.revoke("r_7", "p_1");

        for (var badToken : List.of("invalid-token", revoked)) {
            var client = connect("r_7");
            sendAuth(client, badToken);

            assertThat(client.awaitJson()).isEqualTo(loadContract("auth.error.invalid.json"));
            assertThat(client.awaitCloseCode()).isEqualTo(4401);
        }
        assertThat(registry.activeSessionCount("r_7")).isZero();
    }

    @Test
    @DisplayName("DB에서 퇴장이 확정되었거나 미참여자인 토큰은 구독할 수 없다")
    void rejectsLeftAndNonParticipantTokens() throws Exception {
        insertParticipant("r_7", "p_left", "g_left", 1, true, true);
        var leftToken = roomTokens.issueTokens("r_7", "p_left").roomToken();
        var nonParticipantToken = roomTokens.issueTokens("r_7", "p_ghost").roomToken();

        for (var token : List.of(leftToken, nonParticipantToken)) {
            var client = connect("r_7");
            sendAuth(client, token);

            assertThat(client.awaitJson()).isEqualTo(loadContract("auth.error.invalid.json"));
            assertThat(client.awaitCloseCode()).isEqualTo(4401);
        }
        assertThat(registry.activeSessionCount("r_7")).isZero();
    }

    @Test
    @DisplayName("다른 방의 토큰으로 연결하면 FORBIDDEN과 4403으로 거부한다")
    void rejectsTokenForDifferentRoom() throws Exception {
        insertParticipant("r_9", "p_other", "g_other", 1, true, false);
        var otherRoomToken = roomTokens.issueTokens("r_9", "p_other").roomToken();

        var client = connect("r_7");
        sendAuth(client, otherRoomToken);

        assertThat(client.awaitJson()).isEqualTo(loadContract("auth.error.forbidden.json"));
        assertThat(client.awaitCloseCode()).isEqualTo(4403);
        assertThat(registry.activeSessionCount("r_7")).isZero();
    }

    @Test
    @DisplayName("인증 전에는 방 이벤트를 받지 않으며 잘못된 첫 메시지는 4400으로 거부한다")
    void doesNotDeliverEventsBeforeAuthAndRejectsMalformedFirstMessage() throws Exception {
        var unauthenticated = connect("r_7");

        publisher.publishParticipantJoined(
                "r_7", new RoomParticipantResponse("p_2", 2, "Player2", Lang.EN), 2);
        assertThat(unauthenticated.pollMessage(200)).isNull();

        unauthenticated.sendText("{\"type\":\"not_auth\",\"data\":{}}");
        var error = unauthenticated.awaitJson();
        assertThat(error.path("type").stringValue()).isEqualTo("auth.error");
        assertThat(error.path("data").path("code").stringValue()).isEqualTo("INVALID_REQUEST");
        assertThat(unauthenticated.awaitCloseCode()).isEqualTo(4400);
    }

    @Test
    @DisplayName("통역 장애 알림은 영향받는 참여자에게만, 목소리 복제 상태는 본인에게만 전달한다")
    void scopesInterpretationAndVoiceCloneEvents() throws Exception {
        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        insertParticipant("r_7", "p_2", "g_2", 2, false, false);
        var token1 = roomTokens.issueTokens("r_7", "p_1").roomToken();
        var token2 = roomTokens.issueTokens("r_7", "p_2").roomToken();

        var p1 = connect("r_7");
        var p2 = connect("r_7");
        sendAuth(p1, token1);
        sendAuth(p2, token2);
        assertThat(p1.awaitJson().path("type").stringValue()).isEqualTo("auth.ok");
        assertThat(p2.awaitJson().path("type").stringValue()).isEqualTo("auth.ok");

        publisher.publishInterpretationStatus(
                "r_7",
                List.of("p_1", "p_1"),
                new InterpretationStatus(InterpretationState.FAILED, InterpretationStage.TTS));
        assertThat(p1.awaitJson()).isEqualTo(loadContract("interpretation.status.json"));
        assertThat(p1.pollMessage(150)).isNull();
        assertThat(p2.pollMessage(200)).isNull();

        publisher.publishVoiceCloneStatus(
                "r_7",
                "p_1",
                new VoiceCloneStatus("vs_123", VoiceCloneState.COLLECTING, 2, "TOO_NOISY"));
        assertThat(p1.awaitJson()).isEqualTo(loadContract("voice_clone.status.json"));
        assertThat(p2.pollMessage(200)).isNull();

        p1.close();
        p2.close();
    }

    @Test
    @DisplayName("재접속한 참여자가 퇴장하면 모든 탭에서 마지막 퇴장 이벤트만 받고 구독을 종료한다")
    void closesAllTabsOnConfirmedLeave() throws Exception {
        insertParticipant("r_7", "p_2", "g_2", 2, false, false);
        var token = roomTokens.issueTokens("r_7", "p_2").roomToken();
        var first = connect("r_7");
        sendAuth(first, token);
        first.awaitJson();
        first.close();
        waitUntil(() -> registry.activeSessionCount("r_7") == 0);

        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        var p1 = connect("r_7");
        sendAuth(p1, roomTokens.issueTokens("r_7", "p_1").roomToken());
        p1.awaitJson();
        var tabs = List.of(connect("r_7"), connect("r_7"));
        for (var tab : tabs) {
            sendAuth(tab, token);
            assertThat(tab.awaitJson().path("type").stringValue()).isEqualTo("auth.ok");
        }
        roomTokens.revoke("r_7", "p_2");
        publisher.publishParticipantLeft("r_7", "p_2", 1, ParticipantLeaveReason.LEFT);
        for (var tab : tabs) {
            assertThat(tab.awaitJson()).isEqualTo(loadContract("participant.left.json"));
            assertThat(tab.awaitCloseCode()).isEqualTo(4401);
        }
        assertThat(p1.awaitJson()).isEqualTo(loadContract("participant.left.json"));
        assertThat(registry.activeSessionCount("r_7")).isEqualTo(1);
        p1.close();
        waitUntil(() -> registry.activeSessionCount("r_7") == 0);
        var retry = connect("r_7");
        sendAuth(retry, token);
        assertThat(retry.awaitJson()).isEqualTo(loadContract("auth.error.invalid.json"));
        assertThat(retry.awaitCloseCode()).isEqualTo(4401);
    }

    @Test
    @DisplayName("내보내기 퇴장 이벤트는 대상에게 전달된 뒤 대상 연결을 종료하고 남은 참여자는 유지한다")
    void closesRemovedParticipantAfterSendingLeftEvent() throws Exception {
        insertParticipant("r_7", "p_1", "g_1", 1, true, false);
        insertParticipant("r_7", "p_2", "g_2", 2, false, false);
        var token1 = roomTokens.issueTokens("r_7", "p_1").roomToken();
        var token2 = roomTokens.issueTokens("r_7", "p_2").roomToken();

        var p1 = connect("r_7");
        var p2 = connect("r_7");
        sendAuth(p1, token1);
        sendAuth(p2, token2);
        p1.awaitJson();
        p2.awaitJson();

        publisher.publishParticipantLeft("r_7", "p_2", 1, ParticipantLeaveReason.REMOVED);
        var p1Removed = p1.awaitJson();
        var p2Removed = p2.awaitJson();
        assertThat(p1Removed.path("data").path("reason").stringValue()).isEqualTo("removed");
        assertThat(p2Removed.path("data").path("reason").stringValue()).isEqualTo("removed");
        assertThat(p2.awaitCloseCode()).isEqualTo(4403);
        waitUntil(() -> registry.activeSessionCount("r_7") == 1);

        p1.close();
    }

    @Test
    @DisplayName("회원 전용 WebSocket 경로 /ws/me는 로그인 세션 없이 접근하면 401 LOGIN_REQUIRED로 차단한다")
    void separatesMemberSessionWsFromRoomTokenWs() throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/ws/me")).build();
        var response =
                HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(401);
        assertThat(json.readTree(response.body()).path("code").stringValue())
                .isEqualTo("LOGIN_REQUIRED");
    }

    private void insertParticipant(
            String roomId,
            String participantId,
            String guestId,
            int number,
            boolean isHost,
            boolean left) {
        db.update(
                """
                INSERT INTO participants (
                    participant_id, room_id, guest_id, number, nickname, is_host,
                    joined_at, left_at, speak_lang, listen_lang, interpretation_on, voice_clone_on,
                    transcript_consent, ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP - INTERVAL '1 minute',
                    CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END,
                    'ko', 'ko', true, false, false, true, false)
                """,
                participantId,
                roomId,
                guestId,
                number,
                "Player" + number,
                isHost,
                left);
    }

    private JsonNode loadContract(String filename) throws IOException {
        return json.readTree(Files.readString(CONTRACTS.resolve(filename)));
    }

    private void sendAuth(TestWsClient client, String token) {
        client.sendText("{\"type\":\"auth\",\"data\":{\"room_token\":\"" + token + "\"}}");
    }

    private TestWsClient connect(String roomId) {
        var client = new TestWsClient(json);
        var ws =
                HttpClient.newHttpClient()
                        .newWebSocketBuilder()
                        .connectTimeout(Duration.ofSeconds(5))
                        .buildAsync(
                                URI.create("ws://localhost:" + port + "/ws/rooms/" + roomId),
                                client)
                        .join();
        client.attach(ws);
        return client;
    }

    private static void waitUntil(java.util.function.BooleanSupplier condition)
            throws InterruptedException {
        long deadline = System.currentTimeMillis() + 3000;
        while (!condition.getAsBoolean() && System.currentTimeMillis() < deadline) {
            Thread.sleep(25);
        }
        assertThat(condition.getAsBoolean()).isTrue();
    }

    static final class TestWsClient implements WebSocket.Listener {

        private final JsonMapper json;
        private final CountDownLatch pings = new CountDownLatch(2);
        private final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
        private final CompletableFuture<Integer> closeCode = new CompletableFuture<>();
        private final StringBuilder buffer = new StringBuilder();
        private WebSocket webSocket;

        TestWsClient(JsonMapper json) {
            this.json = json;
        }

        void attach(WebSocket webSocket) {
            this.webSocket = webSocket;
        }

        void sendText(String payload) {
            webSocket.sendText(payload, true).join();
        }

        void close() {
            if (!closeCode.isDone()) {
                webSocket.sendClose(WebSocket.NORMAL_CLOSURE, "done").join();
            }
        }

        JsonNode awaitJson() throws InterruptedException {
            var raw = messages.poll(3, TimeUnit.SECONDS);
            assertThat(raw).as("WebSocket 메시지를 기다렸지만 받지 못했습니다").isNotNull();
            return json.readTree(raw);
        }

        String pollMessage(long timeoutMs) throws InterruptedException {
            return messages.poll(timeoutMs, TimeUnit.MILLISECONDS);
        }

        int awaitCloseCode() throws Exception {
            return closeCode.get(3, TimeUnit.SECONDS);
        }

        @Override
        public CompletionStage<?> onPing(WebSocket webSocket, ByteBuffer message) {
            pings.countDown();
            return WebSocket.Listener.super.onPing(webSocket, message);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            buffer.append(data);
            if (last) {
                messages.add(buffer.toString());
                buffer.setLength(0);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            closeCode.complete(statusCode);
            return null;
        }
    }
}
