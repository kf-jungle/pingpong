package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.pingpong.api.agent.VoiceCommandInterpreter.Command;
import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.TermCommand;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.glossary.RoomGlossarySnapshots;
import com.pingpong.api.websocket.RoomSessionRegistry;
import com.pingpong.api.websocket.RoomWebSocketHandler;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 명령 시험이 함께 쓰는 방. 요청자(p_1, 방장), Alex(p_2), 소희(p_3)가 있고 요청자의 화면은 명령에 바로 답한다. */
abstract class CommandTestRoom {

    static final String WORKER = "local-only-voice-command-test-token";
    static final String ROOM = "r_44";
    static final VolumeChange QUIETER = new VolumeChange(VolumeChange.Mode.SCALE, 50);
    static final MuteChange MUTE = new MuteChange(true);
    static final MuteChange UNMUTE = new MuteChange(false);
    static final OriginalChange ORIGINAL = new OriginalChange(true);

    @Autowired JdbcTemplate db;
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;
    @Autowired RoomTokenService tokens;
    @Autowired RoomSessionRegistry sessions;
    @Autowired RoomWebSocketHandler socket;
    @Autowired RoomGlossarySnapshots snapshots;
    @Autowired PendingCommands pending;
    @MockitoBean VoiceCommandInterpreter interpreter;
    @Autowired AiQuota quota;
    @MockitoBean TextAi ai;
    @LocalServerPort int port;

    /** 요청자의 화면이 받은 이벤트. 음량 명령에는 {@link #screenResult} 로 답한다. */
    final BlockingQueue<JsonNode> screen = new LinkedBlockingQueue<>();

    final BlockingQueue<JsonNode> teammate = new LinkedBlockingQueue<>();
    final AtomicInteger events = new AtomicInteger();
    final Map<String, String> roomTokens = new ConcurrentHashMap<>();
    WebSocketSession mine;
    WebSocketSession theirs;
    volatile String screenResult;
    final RedisMessageListenerContainer subscription = new RedisMessageListenerContainer();
    final BlockingQueue<JsonNode> notices = new LinkedBlockingQueue<>();

    @BeforeEach
    void openRoom() throws Exception {
        db.update(
                "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES (?, '테스트 방', 'pubg', 4, 'private')",
                ROOM);
        db.update(
                """
                INSERT INTO users (user_id, nickname, tag, ai_processing_consent,
                    ai_processing_changed_at, ai_processing_version)
                VALUES ('u_44', '요청자', '0044', true, now() - interval '1 hour', ?)
                """,
                com.pingpong.api.profile.MemberAccounts.NOTICE_VERSION);
        join("p_1", "u_44", null, 1, "요청자");
        join("p_2", null, "g_2", 2, "Alex");
        join("p_3", null, "g_3", 3, "소희");
        screenResult = contract("websocket/client.command_result.json");
        mine = open("p_1", screen);
        theirs = open("p_2", teammate);
        subscription.setConnectionFactory(redis.getRequiredConnectionFactory());
        subscription.addMessageListener(
                (message, pattern) ->
                        notices.add(
                                json.readTree(
                                        new String(message.getBody(), StandardCharsets.UTF_8))),
                new ChannelTopic("room:" + ROOM));
        subscription.afterPropertiesSet();
        subscription.start();
    }

    void join(String id, String userId, String guestId, int number, String nickname) {
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, user_id, guest_id, number, nickname, is_host,
                    speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                    ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'ko', 'ko', true, false, false, true, false)
                """,
                id,
                ROOM,
                userId,
                guestId,
                number,
                nickname,
                number == 1);
    }

    WebSocketSession open(String participantId, BlockingQueue<JsonNode> received) throws Exception {
        var token = tokens.issueTokens(ROOM, participantId).roomToken();
        roomTokens.put(participantId, token);
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("ws_" + participantId);
        when(session.isOpen()).thenReturn(true);
        when(session.getAttributes())
                .thenReturn(
                        new ConcurrentHashMap<>(
                                Map.of(
                                        "roomTokenHash",
                                        RoomTokenService.hash(token),
                                        "authenticated",
                                        true)));
        doAnswer(
                        call -> {
                            var event =
                                    json.readTree(((TextMessage) call.getArgument(0)).getPayload());
                            // 받았다고 알린 뒤에는 시험이 답을 바꿀 수 있어, 답할지를 먼저 정한다.
                            var result = screenResult;
                            received.add(event);
                            if (result != null
                                    && event.path("type").asString().equals("client.command")) {
                                answerScreen(
                                        session, event.at("/data/command_id").asString(), result);
                            }
                            return null;
                        })
                .when(session)
                .sendMessage(any());
        sessions.register(new RoomParticipant(ROOM, participantId), session);
        return session;
    }

    void answerScreen(WebSocketSession session, String commandId, String result) throws Exception {
        socket.handleMessage(
                session, new TextMessage(result.replace("\"cmd_2\"", '"' + commandId + '"')));
    }

    @AfterEach
    void closeRoom() throws Exception {
        sessions.unregister(mine);
        sessions.unregister(theirs);
        subscription.destroy();
        for (var id : List.of("p_1", "p_2")) tokens.revoke(ROOM, id);
        redis.delete(redis.keys("ai_usage:*"));
        redis.delete("room:" + ROOM + ":state");
        snapshots.deleteAll(ROOM);
        db.update("DELETE FROM room_terms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM room_invites WHERE room_id = ?", ROOM);
        db.update("DELETE FROM room_cleanup_jobs WHERE room_id = ?", ROOM);
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM users WHERE user_id IN ('u_44', 'u_44_2')");
    }

    /** 답하지 않은 질문이 남아 있으면 다음 시험의 화면에 끝났다는 알림이 온다. */
    @AfterEach
    void endQuestion() {
        var held = pending.find(new RoomParticipant(ROOM, "p_1"));
        if (held != null) pending.take(held);
    }

    static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/" + name));
    }

    void understands(PlayerCommand volume) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.ofNullable(volume));
        namedBy("Alex", "알렉스");
    }

    /** 2번을 부르는 이름들. 질문을 들려주는 동안 만든다. */
    void namedBy(String... names) {
        when(interpreter.candidates(any(), any(), any(), any()))
                .thenReturn(
                        List.of(
                                new VoiceAnswer.Candidate(2, List.of(names)),
                                new VoiceAnswer.Candidate(3, List.of("소희"))));
    }

    void understandsTerm(String word, String meaning) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(new TermCommand(word, meaning)));
    }

    /** 용어의 번역을 만드는 모델. 번역할 언어의 이름을 표현으로 돌려준다. */
    void translates(Runnable before) {
        when(ai.ask(any(), any(), any()))
                .thenAnswer(call -> {
                    before.run();
                    String instructions = call.getArgument(1);
                    var language =
                            Stream.of("English", "Japanese", "Chinese")
                                    .filter(it -> instructions.contains(it + "-speaking"))
                                    .findFirst()
                                    .orElseThrow();
                    return json.readValue(
                            "{\"expression\":\"" + language + "\"}", call.<Class<?>>getArgument(0));
                });
    }

    void openGlossary() throws Exception {
        snapshots.createForNewRoom(ROOM, "pubg", null);
        redis.opsForValue()
                .set(
                        "room:" + ROOM + ":state",
                        contract("redis/state.json").replace("\"r_1\"", '"' + ROOM + '"'));
    }

    List<Map<String, Object>> savedTerms() {
        return db.queryForList(
                "SELECT source_text, meaning, translations::text, created_by FROM room_terms WHERE room_id = ?",
                ROOM);
    }

    void answerOnScreen(WebSocketSession session, String commandId, String answer)
            throws Exception {
        socket.handleMessage(
                session,
                new TextMessage(
                        contract("websocket/agent.confirm.json")
                                .replace("\"cmd_3\"", '"' + commandId + '"')
                                .replace("\"yes\"", '"' + answer + '"')));
    }

    void withoutValues() {
        screenResult = screenResult.replaceFirst("(?s)\"values\": \\{.*?\\}", "\"values\": null");
    }

    void speaks(String participantId, String lang) {
        db.update(
                "UPDATE participants SET speak_lang = ? WHERE participant_id = ?",
                lang,
                participantId);
    }

    static PlayerCommand aimedAt(Integer number) {
        return aimedAt(number, QUIETER);
    }

    static PlayerCommand aimedAt(Integer number, PlayerChange change) {
        return new PlayerCommand(change, Optional.ofNullable(number), number == null);
    }

    JsonNode say(String text) throws Exception {
        return say(text, null);
    }

    JsonNode say(String text, String commandId) throws Exception {
        return send("e_" + events.incrementAndGet(), text, commandId);
    }

    /** 부르는 이름으로 답한다. 이름은 질문한 뒤에 만들므로 준비될 때까지 다시 말한다. */
    JsonNode answerByName(String name, String commandId) throws Exception {
        var until = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        var response = say(name, commandId);
        while (response.path("code").asString("").equals("COMMAND_NOT_FOUND")
                && System.nanoTime() < until) {
            response = say(name, commandId);
        }
        return response;
    }

    JsonNode send(String eventId, String text, String commandId) throws Exception {
        return send("p_1", eventId, text, commandId);
    }

    JsonNode send(String participantId, String eventId, String text, String commandId)
            throws Exception {
        var body = json.createObjectNode();
        body.put("event_id", ROOM + eventId + System.identityHashCode(this));
        body.put("command_id", commandId);
        body.put("room_id", ROOM);
        body.put("participant_id", participantId);
        body.put("lang", "ko");
        body.put("text", text);
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/internal/voice-commands"))
                        .header("Authorization", "Bearer " + WORKER)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                        .build();
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            return json.readTree(response.body());
        }
    }

    static void assertOutcome(JsonNode response, String state, String code) {
        assertThat(response.path("state").asString()).isEqualTo(state);
        if (code == null) assertThat(response.path("code").isNull()).isTrue();
        else assertThat(response.path("code").asString()).isEqualTo(code);
    }

    static String reply(JsonNode response) {
        return response.at("/reply/text").asString();
    }

    JsonNode nextOnScreen(String type) throws Exception {
        var event = screen.poll(3, TimeUnit.SECONDS);
        assertThat(event).isNotNull();
        assertThat(event.path("type").asString()).isEqualTo(type);
        return event.path("data");
    }

    HttpResponse<String> post(String participantId, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/rooms/"
                                                + ROOM
                                                + "/agent/messages"))
                        .header("Authorization", "Bearer " + roomTokens.get(participantId))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    JsonNode type(String participantId, String eventId, String text, String commandId)
            throws Exception {
        var body = (ObjectNode) json.readTree(contract("agent/message.request.json"));
        body.put("event_id", eventId + System.identityHashCode(this));
        body.put("command_id", commandId);
        body.put("text", text);
        var response = post(participantId, body.toString());
        assertThat(response.statusCode()).isEqualTo(200);
        return json.readTree(response.body());
    }

    JsonNode type(String text, String commandId) throws Exception {
        return type("p_1", "t_" + events.incrementAndGet(), text, commandId);
    }

    JsonNode type(String text) throws Exception {
        return type(text, null);
    }

    void understandsAs(Command command) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(command));
    }

    static JsonNode withoutCommandId(JsonNode event) {
        return ((ObjectNode) event.deepCopy()).without("command_id");
    }

    void nothingMoreOnScreen() throws Exception {
        assertThat(screen.poll(300, TimeUnit.MILLISECONDS)).isNull();
    }
}
