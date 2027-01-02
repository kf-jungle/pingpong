package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteCodeCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.TermCommand;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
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
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "VOICE_CLONE_WORKER_TOKEN=" + VoiceCommandTests.WORKER,
            "pingpong.voice-command.answer-wait=1s",
            "pingpong.voice-command.result-wait=500ms"
        })
class VoiceCommandTests {

    static final String WORKER = "local-only-voice-command-test-token";
    private static final String ROOM = "r_44";
    private static final VolumeChange QUIETER = new VolumeChange(VolumeChange.Mode.SCALE, 50);
    private static final MuteChange MUTE = new MuteChange(true);
    private static final MuteChange UNMUTE = new MuteChange(false);
    private static final OriginalChange ORIGINAL = new OriginalChange(true);

    @Autowired JdbcTemplate db;
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;
    @Autowired RoomTokenService tokens;
    @Autowired RoomSessionRegistry sessions;
    @Autowired RoomWebSocketHandler socket;
    @Autowired RoomGlossarySnapshots snapshots;
    @MockitoBean VoiceCommandInterpreter interpreter;
    @Autowired AiQuota quota;
    @MockitoBean TextAi ai;
    @LocalServerPort int port;

    /** 요청자의 화면이 받은 이벤트. 음량 명령에는 {@link #screenResult} 로 답한다. */
    private final BlockingQueue<JsonNode> screen = new LinkedBlockingQueue<>();

    private final BlockingQueue<JsonNode> teammate = new LinkedBlockingQueue<>();
    private final AtomicInteger events = new AtomicInteger();
    private WebSocketSession mine;
    private WebSocketSession theirs;
    private volatile String screenResult;
    private final RedisMessageListenerContainer subscription = new RedisMessageListenerContainer();
    private final BlockingQueue<JsonNode> notices = new LinkedBlockingQueue<>();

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

    private void join(String id, String userId, String guestId, int number, String nickname) {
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

    private WebSocketSession open(String participantId, BlockingQueue<JsonNode> received)
            throws Exception {
        var token = tokens.issueTokens(ROOM, participantId).roomToken();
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

    private void answerScreen(WebSocketSession session, String commandId, String result)
            throws Exception {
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
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM users WHERE user_id IN ('u_44', 'u_44_2')");
    }

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/" + name));
    }

    private void understands(PlayerCommand volume) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.ofNullable(volume));
        namedBy("Alex", "알렉스");
    }

    /** 2번을 부르는 이름들. 질문을 들려주는 동안 만든다. */
    private void namedBy(String... names) {
        when(interpreter.candidates(any(), any(), any(), any()))
                .thenReturn(
                        List.of(
                                new VoiceAnswer.Candidate(2, List.of(names)),
                                new VoiceAnswer.Candidate(3, List.of("소희"))));
    }

    private void understandsTerm(String word, String meaning) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(new TermCommand(word, meaning)));
    }

    /** 용어의 번역을 만드는 모델. 번역할 언어의 이름을 표현으로 돌려준다. */
    private void translates(Runnable before) {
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

    private void openGlossary() throws Exception {
        snapshots.createForNewRoom(ROOM, "pubg", null);
        redis.opsForValue()
                .set(
                        "room:" + ROOM + ":state",
                        contract("redis/state.json").replace("\"r_1\"", '"' + ROOM + '"'));
    }

    private List<Map<String, Object>> savedTerms() {
        return db.queryForList(
                "SELECT source_text, meaning, translations::text, created_by FROM room_terms WHERE room_id = ?",
                ROOM);
    }

    private void answerOnScreen(WebSocketSession session, String commandId, String answer)
            throws Exception {
        socket.handleMessage(
                session,
                new TextMessage(
                        contract("websocket/agent.confirm.json")
                                .replace("\"cmd_3\"", '"' + commandId + '"')
                                .replace("\"yes\"", '"' + answer + '"')));
    }

    private void withoutValues() {
        screenResult = screenResult.replaceFirst("(?s)\"values\": \\{.*?\\}", "\"values\": null");
    }

    private void speaks(String participantId, String lang) {
        db.update(
                "UPDATE participants SET speak_lang = ? WHERE participant_id = ?",
                lang,
                participantId);
    }

    private static PlayerCommand aimedAt(Integer number) {
        return aimedAt(number, QUIETER);
    }

    private static PlayerCommand aimedAt(Integer number, PlayerChange change) {
        return new PlayerCommand(change, Optional.ofNullable(number), number == null);
    }

    private JsonNode say(String text) throws Exception {
        return say(text, null);
    }

    private JsonNode say(String text, String commandId) throws Exception {
        return send("e_" + events.incrementAndGet(), text, commandId);
    }

    /** 부르는 이름으로 답한다. 이름은 질문한 뒤에 만들므로 준비될 때까지 다시 말한다. */
    private JsonNode answerByName(String name, String commandId) throws Exception {
        var until = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        var response = say(name, commandId);
        while (response.path("code").asString("").equals("COMMAND_NOT_FOUND")
                && System.nanoTime() < until) {
            response = say(name, commandId);
        }
        return response;
    }

    private JsonNode send(String eventId, String text, String commandId) throws Exception {
        return send("p_1", eventId, text, commandId);
    }

    private JsonNode send(String participantId, String eventId, String text, String commandId)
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

    private static void assertOutcome(JsonNode response, String state, String code) {
        assertThat(response.path("state").asString()).isEqualTo(state);
        if (code == null) assertThat(response.path("code").isNull()).isTrue();
        else assertThat(response.path("code").asString()).isEqualTo(code);
    }

    private static String reply(JsonNode response) {
        return response.at("/reply/text").asString();
    }

    private JsonNode nextOnScreen(String type) throws Exception {
        var event = screen.poll(3, TimeUnit.SECONDS);
        assertThat(event).isNotNull();
        assertThat(event.path("type").asString()).isEqualTo(type);
        return event.path("data");
    }

    @Test
    @DisplayName("명령한 사람의 화면에서만 음량을 바꾸고, 바꾼 결과를 말과 화면으로 알린다")
    void changesVolumeOnlyOnRequestersScreen() throws Exception {
        understands(aimedAt(2));

        var response = say("알렉스 소리 줄여 줘");

        assertOutcome(response, "done", null);
        assertThat(reply(response)).isEqualTo("Alex 소리를 줄였어요.");
        assertThat(response.at("/reply/lang").asString()).isEqualTo("ko");
        var command = nextOnScreen("client.command");
        assertThat(command.path("command_id")).isEqualTo(response.path("command_id"));
        assertThat(command.path("name").asString()).isEqualTo("set_volume");
        assertThat(command.path("args"))
                .isEqualTo(
                        json.readTree(
                                "{\"target_participant_id\":\"p_2\",\"mode\":\"scale\",\"value\":50}"));
        var shown = nextOnScreen("agent.reply");
        assertThat(shown.path("state").asString()).isEqualTo("done");
        assertThat(shown.path("text").asString()).isEqualTo("Alex 소리를 줄였어요.");
        assertThat(shown.path("values")).isEqualTo(json.readTree("{\"before\":80,\"after\":40}"));
        assertThat(teammate).isEmpty();
    }

    @Test
    @DisplayName("명령한 사람의 화면에서만 팀원을 음소거한다")
    void mutesOnlyOnRequestersScreen() throws Exception {
        understands(aimedAt(2, MUTE));
        withoutValues();

        var response = say("2번 잠깐 뮤트해 줘");

        assertOutcome(response, "done", null);
        assertThat(reply(response)).isEqualTo("Alex 소리를 껐어요.");
        var command = nextOnScreen("client.command");
        var example = json.readTree(contract("websocket/client.command.mute.json")).path("data");
        assertThat(command.path("name")).isEqualTo(example.path("name"));
        assertThat(command.path("args")).isEqualTo(example.path("args"));
        var shown = nextOnScreen("agent.reply");
        assertThat(shown.path("name").asString()).isEqualTo("set_muted");
        assertThat(shown.path("values").isNull()).isTrue();
        assertThat(shown.path("text").asString()).isEqualTo("Alex 소리를 껐어요.");
        assertThat(teammate).isEmpty();
    }

    @Test
    @DisplayName("누구의 음소거를 풀지 말하지 않으면 되묻고, 답이 오면 푼다")
    void unmutesAfterAsking() throws Exception {
        understands(aimedAt(null, UNMUTE));

        var question = say("음소거 풀어 줘");
        assertOutcome(question, "clarifying", null);
        assertThat(reply(question)).isEqualTo("누구 소리를 다시 켤까요?");
        assertThat(nextOnScreen("agent.reply").path("name").asString()).isEqualTo("set_muted");

        var done = answerByName("알렉스", question.path("command_id").asString());
        assertOutcome(done, "done", null);
        assertThat(reply(done)).isEqualTo("Alex 소리를 다시 켰어요.");
        assertThat(nextOnScreen("client.command").at("/args/muted").asBoolean(true)).isFalse();
    }

    @Test
    @DisplayName("음소거한 사람의 음량을 바꾸면 아직 음소거 중이라고 알린다")
    void tellsThatPlayerIsStillMuted() throws Exception {
        understands(aimedAt(2));
        screenResult = screenResult.replace("\"muted\": false", "\"muted\": true");

        assertThat(reply(say("알렉스 소리 줄여 줘"))).isEqualTo("Alex 소리를 줄였어요. 지금은 음소거 중이에요.");
    }

    @Test
    @DisplayName("사람을 말하면 그 사람이 쓰는 언어의 원음을 켠다")
    void playsOriginalByLanguageOfPlayer() throws Exception {
        speaks("p_2", "en");
        understands(aimedAt(2, ORIGINAL));
        withoutValues();

        var response = say("알렉스 원음도 들려줘");

        assertOutcome(response, "done", null);
        assertThat(reply(response)).isEqualTo("영어 원음도 함께 들려드릴게요.");
        var command = nextOnScreen("client.command");
        var example = json.readTree(contract("websocket/client.command.original.json"));
        assertThat(command.path("name")).isEqualTo(example.at("/data/name"));
        assertThat(command.path("args")).isEqualTo(example.at("/data/args"));
        assertThat(nextOnScreen("agent.reply").path("name").asString())
                .isEqualTo("set_original_audio");
        assertThat(teammate).isEmpty();

        understands(aimedAt(2, new OriginalChange(false)));
        assertThat(reply(say("알렉스 원음 꺼 줘"))).isEqualTo("영어 원음을 껐어요.");
        assertThat(nextOnScreen("client.command").at("/args/on").asBoolean(true)).isFalse();
    }

    @Test
    @DisplayName("통역해서 듣는 언어가 하나면 바로 켜고, 둘이면 되묻는다")
    void asksWhoseOriginalOnlyWhenLanguagesDiffer() throws Exception {
        speaks("p_2", "en");
        understands(aimedAt(null, ORIGINAL));
        withoutValues();

        assertOutcome(say("원음도 들려줘"), "done", null);
        assertThat(nextOnScreen("client.command").at("/args/lang").asString()).isEqualTo("en");
        nextOnScreen("agent.reply");

        speaks("p_3", "ja");
        var question = say("원음도 들려줘");
        assertOutcome(question, "clarifying", null);
        assertThat(reply(question)).isEqualTo("누구 원음을 함께 들려드릴까요?");
        nextOnScreen("agent.reply");

        var done = answerByName("소희", question.path("command_id").asString());
        assertThat(reply(done)).isEqualTo("일본어 원음도 함께 들려드릴게요.");
        assertThat(nextOnScreen("client.command").at("/args/lang").asString()).isEqualTo("ja");
    }

    @Test
    @DisplayName("되묻는 사이에 말하는 언어를 바꾸면 바꾼 언어로 켜고, 나갔으면 켜지 않는다")
    void followsLanguageChangedWhileAsking() throws Exception {
        speaks("p_2", "en");
        speaks("p_3", "ja");
        understands(aimedAt(null, ORIGINAL));
        withoutValues();
        var id = say("원음도 들려줘").path("command_id").asString();
        nextOnScreen("agent.reply");

        speaks("p_2", "zh");
        answerByName("알렉스", id);
        assertThat(nextOnScreen("client.command").at("/args/lang").asString()).isEqualTo("zh");

        id = say("원음도 들려줘").path("command_id").asString();
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_2'");
        assertOutcome(answerByName("알렉스", id), "failed", "NOT_FOUND");
    }

    @Test
    @DisplayName("통역을 끄고 듣는 중이면 원음을 껐다고 하지 않는다")
    void doesNotClaimToTurnOffOriginalHeardAlone() throws Exception {
        speaks("p_2", "en");
        understands(aimedAt(2, new OriginalChange(false)));
        withoutValues();
        screenResult =
                screenResult
                        .replace("\"ok\": true", "\"ok\": false")
                        .replace("\"code\": null", "\"code\": \"INVALID_REQUEST\"");

        var response = say("알렉스 원음 꺼 줘");

        assertOutcome(response, "rejected", "INVALID_REQUEST");
        assertThat(reply(response)).isEqualTo("지금은 통역을 끄고 원음만 듣고 있어요.");
    }

    @Test
    @DisplayName("통역하지 않는 언어는 이미 원음으로 듣고 있다고 알리고 아무것도 바꾸지 않는다")
    void keepsLanguageThatIsNotInterpreted() throws Exception {
        speaks("p_2", "en");
        understands(aimedAt(3, ORIGINAL));

        var response = say("소희 원음도 들려줘");

        assertOutcome(response, "rejected", "INVALID_REQUEST");
        assertThat(reply(response)).isEqualTo("한국어는 통역 없이 원음으로 듣고 있어요.");
        assertThat(screen).extracting(it -> it.path("type").asString()).containsOnly("agent.reply");
    }

    @Test
    @DisplayName("결과를 소리로 듣지 않기로 했으면 화면에만 알린다")
    void staysQuietWhenTurnedOff() throws Exception {
        understands(aimedAt(2));
        screenResult = screenResult.replace("\"read_aloud\": true", "\"read_aloud\": false");

        var response = say("알렉스 소리 줄여 줘");

        assertOutcome(response, "done", null);
        assertThat(response.path("reply").isNull()).isTrue();
        nextOnScreen("client.command");
        assertThat(nextOnScreen("agent.reply").path("text").asString()).isEqualTo("Alex 소리를 줄였어요.");
    }

    @Test
    @DisplayName("대상을 말하지 않으면 되묻고, 답이 아닌 말은 돌려보낸 뒤 답이 오면 실행한다")
    void asksWhoAndWaitsForAnswer() throws Exception {
        understands(aimedAt(null));

        var question = say("소리 줄여 줘");
        assertOutcome(question, "clarifying", null);
        assertThat(reply(question)).isEqualTo("누구 소리를 줄일까요?");
        var id = question.path("command_id").asString();
        assertThat(nextOnScreen("agent.reply").path("state").asString()).isEqualTo("clarifying");

        var talk = say("알렉스 뒤에 적!", id);
        assertOutcome(talk, "clarifying", "COMMAND_NOT_FOUND");
        assertThat(talk.path("reply").isNull()).isTrue();
        assertThat(screen).isEmpty();

        var done = answerByName("알렉스요.", id);
        assertOutcome(done, "done", null);
        assertThat(done.path("command_id").asString()).isEqualTo(id);
        assertThat(nextOnScreen("client.command").at("/args/target_participant_id").asString())
                .isEqualTo("p_2");
        // 답은 AI 에 보내지 않는다.
        verify(interpreter, times(1)).interpret(any(), any(), any(), any(), any());

        assertOutcome(say("2번", id), "cancelled", "CONFIRM_EXPIRED");
    }

    @Test
    @DisplayName("없는 번호로 답하면 같은 질문을 다시 하고, 취소하면 아무것도 바꾸지 않는다")
    void asksAgainAndCancels() throws Exception {
        understands(aimedAt(null));
        var id = say("소리 줄여 줘").path("command_id").asString();

        var again = say("7번", id);
        assertOutcome(again, "clarifying", null);
        assertThat(reply(again)).isEqualTo("누구 소리를 줄일까요?");

        var cancelled = say("취소", id);
        assertOutcome(cancelled, "cancelled", null);
        assertThat(reply(cancelled)).isEqualTo("취소했어요.");
        assertThat(screen).extracting(it -> it.path("type").asString()).containsOnly("agent.reply");
    }

    @Test
    @DisplayName("같은 이름으로 답하면 번호를 알려 주고 번호로 고르게 한다")
    void asksNumberForSameName() throws Exception {
        db.update("UPDATE participants SET nickname = 'Alex' WHERE participant_id = 'p_3'");
        understands(new PlayerCommand(QUIETER, Optional.empty(), false));
        when(interpreter.candidates(any(), any(), any(), any()))
                .thenReturn(
                        List.of(
                                new VoiceAnswer.Candidate(2, List.of("Alex")),
                                new VoiceAnswer.Candidate(3, List.of("Alex"))));
        var id = say("알렉스 소리 줄여 줘").path("command_id").asString();

        var question = say("Alex", id);

        assertOutcome(question, "clarifying", null);
        assertThat(reply(question)).isEqualTo("이름이 같은 사람이 있어요. 번호로 말해 주세요. 2번 Alex, 3번 Alex.");
        assertOutcome(say("3번", id), "done", null);
    }

    @Test
    @DisplayName("답이 없으면 질문을 끝내고 워커와 화면에 알린다")
    void endsQuestionWithoutAnswer() throws Exception {
        redis.opsForValue().set("room:" + ROOM + ":state", "{\"version\":7}");
        understands(aimedAt(null));
        var id = say("소리 줄여 줘").path("command_id").asString();
        nextOnScreen("agent.reply");

        var notice = notices.poll(5, TimeUnit.SECONDS);

        var expected =
                contract("redis/room.agent.pending_ended.json")
                        .replace("\"cmd_1\"", '"' + id + '"');
        assertThat(notice).isEqualTo(json.readTree(expected));
        var shown = nextOnScreen("agent.reply");
        assertThat(shown.path("state").asString()).isEqualTo("cancelled");
        assertThat(shown.path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        assertOutcome(say("2번", id), "cancelled", "CONFIRM_EXPIRED");
    }

    @Test
    @DisplayName("질문 중에 다시 불러 답하면 답으로, 새 명령을 하면 앞의 질문을 끝내고 새로 처리한다")
    void acceptsNewCommandWhileAsking() throws Exception {
        understands(aimedAt(null));
        var first = say("소리 줄여 줘").path("command_id").asString();
        assertThat(say("2번").path("command_id").asString()).isEqualTo(first);

        var second = say("소리 줄여 줘").path("command_id").asString();
        understands(aimedAt(3));
        var third = say("소희 소리 줄여 줘");

        assertOutcome(third, "done", null);
        assertThat(third.path("command_id").asString()).isNotEqualTo(second);
        assertOutcome(say("2번", second), "cancelled", "CONFIRM_EXPIRED");
    }

    @Test
    @DisplayName("둘만 있는 방에서는 이름을 말하지 않아도 되묻지 않는다")
    void skipsQuestionWithOneTeammate() throws Exception {
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_3'");
        understands(aimedAt(null));
        assertOutcome(say("소리 줄여 줘"), "done", null);

        // 방에 없는 이름을 말했으면 남은 한 사람으로 바꿔 듣지 않는다.
        understands(new PlayerCommand(QUIETER, Optional.empty(), false));
        assertOutcome(say("민수 소리 줄여 줘"), "clarifying", null);

        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_2'");
        assertOutcome(say("소리 줄여 줘"), "rejected", "NOT_FOUND");
    }

    @Test
    @DisplayName("같은 요청을 다시 받으면 두 번 실행하지 않고 앞의 응답을 돌려준다")
    void runsSameEventOnce() throws Exception {
        understands(aimedAt(2));

        var first = send("same", "알렉스 소리 줄여 줘", null);
        var second = send("same", "알렉스 소리 줄여 줘", null);

        assertThat(second).isEqualTo(first);
        verify(interpreter, times(1)).interpret(any(), any(), any(), any(), any());
        nextOnScreen("client.command");
        nextOnScreen("agent.reply");
        assertThat(screen).isEmpty();
    }

    @Test
    @DisplayName("화면이 답하지 않거나 연결되지 않았으면 바꿨다고 말하지 않는다")
    void neverClaimsUnconfirmedChange() throws Exception {
        understands(aimedAt(2));
        screenResult = null;
        assertOutcome(say("알렉스 소리 줄여 줘"), "failed", "RESULT_UNKNOWN");

        sessions.unregister(mine);
        assertOutcome(say("알렉스 소리 줄여 줘"), "failed", "CLIENT_UNAVAILABLE");
    }

    @Test
    @DisplayName("다른 참여자가 보낸 결과는 믿지 않는다")
    void ignoresResultFromSomeoneElse() throws Exception {
        understands(aimedAt(2));
        var result = screenResult;
        screenResult = null;
        var response = CompletableFuture.supplyAsync(() -> uncheckedSay("알렉스 소리 줄여 줘"));
        var id = nextOnScreen("client.command").path("command_id").asString();

        answerScreen(theirs, id, result);

        assertOutcome(response.join(), "failed", "RESULT_UNKNOWN");
    }

    private JsonNode uncheckedSay(String text) {
        try {
            return say(text);
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }

    @Test
    @DisplayName("대상이 그사이 나갔으면 실패로 알린다")
    void reportsMissingTarget() throws Exception {
        understands(aimedAt(2));
        screenResult =
                """
                {"type":"client.command_result","data":{"command_id":"cmd_2","ok":false,"values":null,"code":"NOT_FOUND","read_aloud":true}}
                """;

        var response = say("알렉스 소리 줄여 줘");

        assertOutcome(response, "failed", "NOT_FOUND");
        assertThat(reply(response)).isEqualTo("그 사람을 방에서 찾지 못했어요.");
    }

    @Test
    @DisplayName("지금 안내에 동의하지 않은 사람의 말은 AI 에 보내지 않는다")
    void requiresCurrentConsent() throws Exception {
        db.update("UPDATE users SET ai_processing_version = 'account-v1' WHERE user_id = 'u_44'");

        var response = say("알렉스 소리 줄여 줘");

        assertOutcome(response, "rejected", "CONSENT_REQUIRED");
        assertThat(reply(response)).isNotBlank();
        verifyNoInteractions(interpreter);
    }

    @Test
    @DisplayName("맞는 명령이 없거나 AI 가 실패하거나 하루 횟수를 다 쓰면 코드로 알린다")
    void reportsWhatWentWrong() throws Exception {
        understands(null);
        var none = say("오늘 날씨 어때");
        assertOutcome(none, "rejected", "COMMAND_NOT_FOUND");
        assertThat(none.path("reply").isNull()).isTrue();
        assertThat(screen).isEmpty();

        when(interpreter.interpret(any(), eq(Lang.KO), any(), any(), any()))
                .thenThrow(new ApiException(ErrorCode.AI_FAILED));
        assertOutcome(say("알렉스 소리 줄여 줘"), "failed", "AI_FAILED");

        for (var key : redis.keys("ai_usage:*")) redis.opsForValue().set(key, "100");
        assertOutcome(say("알렉스 소리 줄여 줘"), "rejected", "AI_LIMIT_REACHED");
        verify(interpreter, times(2)).interpret(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("방에 없는 사람의 명령은 처리하지 않는다")
    void rejectsSomeoneWhoLeft() throws Exception {
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_1'");

        assertOutcome(say("알렉스 소리 줄여 줘"), "rejected", "ROOM_TOKEN_INVALID");
        verifyNoInteractions(interpreter);
    }

    @Test
    @DisplayName("화면이 잘못된 결과를 보내도 연결을 유지하고 다음 명령을 실행한다")
    void survivesMalformedResult() throws Exception {
        for (var data : List.of("null", "\"cmd\"", "{}", "{\"ok\": \"?\"}")) {
            socket.handleMessage(
                    mine,
                    new TextMessage("{\"type\":\"client.command_result\",\"data\":" + data + "}"));
        }

        understands(aimedAt(2));
        assertOutcome(say("알렉스 소리 줄여 줘"), "done", null);
    }

    @Test
    @DisplayName("요청 ID 가 겹쳐도 다른 사람의 응답을 돌려주지 않는다")
    void keepsPeopleApart() throws Exception {
        understands(aimedAt(2));

        var first = send("p_1", "same", "알렉스 소리 줄여 줘", null);
        var second = send("p_2", "same", "소리 줄여 줘", null);

        assertOutcome(first, "done", null);
        assertOutcome(second, "rejected", "CONSENT_REQUIRED");
        assertThat(second.path("command_id")).isNotEqualTo(first.path("command_id"));
    }

    @Test
    @DisplayName("지금 안내에 동의한 사람의 닉네임만 해석에 쓴다")
    void sharesNamesOnlyWithConsent() throws Exception {
        db.update(
                """
                INSERT INTO consent_history (event_id, actor_id, room_id, action, notice_version,
                    ai_processing, voice_sample, transcript, expires_at, recorded_at)
                SELECT gen_random_uuid(), id, ?, 'SPEAK', version, true, false, false,
                    now() + interval '23 hours', now() - interval '1 hour'
                FROM (VALUES ('p_2', 'room-entry-v5'), ('p_3', 'room-entry-v3')) AS agreed(id, version)
                """,
                ROOM);
        try {
            understands(aimedAt(2));

            assertOutcome(say("알렉스 소리 줄여 줘"), "done", null);

            verify(interpreter).interpret(any(), any(), any(), eq(Set.of("p_1", "p_2")), any());

            // 첫 해석을 기다리는 사이에 동의를 거두면 부르는 이름을 만들 때는 보내지 않는다.
            when(interpreter.interpret(any(), any(), any(), any(), any()))
                    .thenAnswer(call -> {
                        db.update(
                                "UPDATE participants SET ai_processing_consent = false WHERE participant_id = 'p_2'");
                        return Optional.of(aimedAt(null));
                    });
            say("소리 줄여 줘");
            verify(interpreter, timeout(3000)).candidates(any(), any(), eq(Set.of("p_1")), any());
        } finally {
            db.update("DELETE FROM consent_history WHERE room_id = ?", ROOM);
        }
    }

    @Test
    @DisplayName("두 명령이 함께 되물으면 나중 질문만 남기고 앞 질문은 끝났다고 알린다")
    void keepsOnlyLatestQuestion() throws Exception {
        namedBy("Alex");
        var slow = new CountDownLatch(1);
        when(interpreter.interpret(eq("느린 명령"), any(), any(), any(), any()))
                .thenAnswer(call -> {
                    slow.await(3, TimeUnit.SECONDS);
                    return Optional.of(aimedAt(null));
                });
        when(interpreter.interpret(eq("빠른 명령"), any(), any(), any(), any()))
                .thenReturn(Optional.of(aimedAt(null)));
        var later = new CompletableFuture<JsonNode>();
        Thread.ofPlatform()
                .daemon()
                .start(() -> {
                    try {
                        later.complete(say("느린 명령"));
                    } catch (Exception ex) {
                        later.completeExceptionally(ex);
                    }
                });
        verify(interpreter, timeout(3000)).interpret(eq("느린 명령"), any(), any(), any(), any());
        var earlier = say("빠른 명령").path("command_id").asString();

        slow.countDown();
        var latest = later.get(3, TimeUnit.SECONDS).path("command_id").asString();

        var notice = notices.poll(3, TimeUnit.SECONDS);
        assertThat(notice).isNotNull();
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(earlier);
        assertOutcome(say("2번", earlier), "cancelled", "CONFIRM_EXPIRED");
        assertOutcome(say("2번", latest), "done", null);
    }

    @Test
    @DisplayName("부르는 이름을 아직 못 만들었으면 기다리지 않고 닉네임과 번호로만 답을 가린다")
    void answersWithoutWaitingForNames() throws Exception {
        understands(aimedAt(null));
        var ready = new CountDownLatch(1);
        when(interpreter.candidates(any(), any(), any(), any()))
                .thenAnswer(call -> {
                    ready.await(5, TimeUnit.SECONDS);
                    return List.of();
                });
        try {
            // 시험하는 컴퓨터가 바쁘면 한 번은 늦을 수 있다. 이름을 기다리면 세 번 모두 늦는다.
            var fastest = Duration.ofMinutes(1);
            String id = null;
            for (var i = 0; i < 3; i++) {
                id = say("소리 줄여 줘").path("command_id").asString();
                var started = System.nanoTime();
                assertOutcome(say("야야야 뒤에 적 있어!", id), "clarifying", "COMMAND_NOT_FOUND");
                var took = Duration.ofNanos(System.nanoTime() - started);
                if (took.compareTo(fastest) < 0) fastest = took;
            }
            assertThat(fastest).isLessThan(Duration.ofMillis(300));

            assertOutcome(say("알렉스", id), "clarifying", "COMMAND_NOT_FOUND");
            assertOutcome(say("2번", id), "done", null);
        } finally {
            ready.countDown();
        }
    }

    @Test
    @DisplayName("방장에게만 방 코드를 한 자리씩 읽어 주고 그 사람 화면에만 보여 준다")
    void tellsRoomCodeOnlyToHost() throws Exception {
        db.update(
                "INSERT INTO room_invites (code, room_id, is_link) VALUES ('048291', ?, false)",
                ROOM);
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(new InviteCodeCommand()));

        var response = say("방 코드 알려 줘");

        assertOutcome(response, "done", null);
        assertThat(reply(response)).isEqualTo("방 코드예요. 0, 4, 8, 2, 9, 1.");
        var expected =
                contract("websocket/agent.reply.room_code.json")
                        .replace("cmd_4", response.path("command_id").asString());
        assertThat(nextOnScreen("agent.reply")).isEqualTo(json.readTree(expected).path("data"));
        assertThat(teammate).isEmpty();

        db.update(
                """
                INSERT INTO consent_history (event_id, actor_id, room_id, action, notice_version,
                    ai_processing, voice_sample, transcript, expires_at, recorded_at)
                VALUES (gen_random_uuid(), 'p_2', ?, 'SPEAK', 'room-entry-v5', true, false, false,
                    now() + interval '23 hours', now() - interval '1 hour')
                """,
                ROOM);
        try {
            var refused = send("p_2", "e_" + events.incrementAndGet(), "방 코드 알려 줘", null);
            assertOutcome(refused, "rejected", "FORBIDDEN");
            assertThat(reply(refused)).isEqualTo("방 코드는 방장만 볼 수 있어요.");
            assertThat(teammate.poll(3, TimeUnit.SECONDS).toString()).doesNotContain("048291");
        } finally {
            db.update("DELETE FROM consent_history WHERE room_id = ?", ROOM);
        }
    }

    @Test
    @DisplayName("방 코드를 아직 만들지 않았으면 새로 만들지 않고 없다고 알린다")
    void doesNotIssueRoomCode() throws Exception {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(new InviteCodeCommand()));

        var response = say("방 코드 알려 줘");

        assertOutcome(response, "done", null);
        assertThat(reply(response)).startsWith("아직 방 코드가 없어요.");
        assertThat(nextOnScreen("agent.reply").at("/values/room_code").isNull()).isTrue();
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM room_invites WHERE room_id = ?",
                                Integer.class,
                                ROOM))
                .isZero();
    }

    @Test
    @DisplayName("용어는 뜻으로 묻고, 좋다고 답해야 저장해 방 전체에 알린다")
    void savesTermAfterYes() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        var ready = new CountDownLatch(1);
        translates(() -> join(ready));

        var question = say("눕혔다는 기절이야");

        assertOutcome(question, "needs_confirm", null);
        assertThat(reply(question)).isEqualTo("눕혔다를 기절로 통역할까요?");
        var id = question.path("command_id").asString();
        var request = nextOnScreen("agent.confirm_request");
        assertThat(request.at("/values/translations").isNull()).isTrue();
        ready.countDown();
        var expected =
                contract("websocket/agent.confirm_request.json")
                        .replace("cmd_3", id)
                        .replace("knocked", "English")
                        .replace("ダウン", "Japanese")
                        .replace("击倒", "Chinese");
        assertThat(nextOnScreen("agent.confirm_request"))
                .isEqualTo(json.readTree(expected).path("data"));
        assertThat(savedTerms()).isEmpty();
        assertOutcome(say("3번 뒤에 적!", id), "needs_confirm", "COMMAND_NOT_FOUND");

        var done = say("응", id);

        assertOutcome(done, "done", null);
        assertThat(reply(done)).isEqualTo("이제 눕혔다를 기절로 통역할게요.");
        assertThat(nextOnScreen("glossary.updated").at("/term/source_text").asString())
                .isEqualTo("눕혔다");
        var saved = contract("websocket/agent.reply.term.json").replace("cmd_3", id);
        assertThat(nextOnScreen("agent.reply")).isEqualTo(json.readTree(saved).path("data"));
        var other = teammate.poll(3, TimeUnit.SECONDS);
        assertThat(other.path("type").asString()).isEqualTo("glossary.updated");
        assertThat(teammate).isEmpty();
        assertThat(savedTerms())
                .singleElement()
                .satisfies(it -> {
                    assertThat(it)
                            .containsEntry("meaning", "기절")
                            .containsEntry("created_by", "p_1");
                    assertThat(it.get("translations").toString())
                            .contains("English", "Japanese", "Chinese");
                });
    }

    private static void join(CountDownLatch latch) {
        try {
            assertThat(latch.await(5, TimeUnit.SECONDS)).isTrue();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    @Test
    @DisplayName("아니라고 답하거나 답이 없으면 전에 쓰던 뜻을 그대로 둔다")
    void keepsTermWithoutYes() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});

        var refused = say("눕혔다는 기절이야").path("command_id").asString();
        assertOutcome(say("아니야", refused), "cancelled", null);

        var ignored = say("눕혔다는 기절이야").path("command_id").asString();
        var notice = notices.poll(5, TimeUnit.SECONDS);
        assertThat(notice.path("type").asString()).isEqualTo("agent.pending_ended");
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(ignored);
        assertOutcome(say("응", ignored), "cancelled", "CONFIRM_EXPIRED");
        assertThat(savedTerms()).isEmpty();
    }

    @Test
    @DisplayName("화면에서 먼저 답하면 그 답으로 끝내고 워커에 알린다. 다른 사람의 답은 받지 않는다")
    void acceptsAnswerFromRequestersScreen() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});
        var id = say("눕혔다는 기절이야").path("command_id").asString();
        nextOnScreen("agent.confirm_request");

        answerOnScreen(theirs, id, "yes");
        assertThat(notices.poll(300, TimeUnit.MILLISECONDS)).isNull();
        answerOnScreen(mine, id, "yes");

        JsonNode notice;
        do {
            notice = notices.poll(5, TimeUnit.SECONDS);
            assertThat(notice).isNotNull();
        } while (!notice.path("type").asString().equals("agent.pending_ended"));
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(id);
        assertThat(notice.at("/data/reply").isNull()).isTrue();
        assertThat(teammate.poll(3, TimeUnit.SECONDS).path("type").asString())
                .isEqualTo("glossary.updated");
        assertThat(savedTerms()).hasSize(1);
        assertOutcome(say("응", id), "cancelled", "CONFIRM_EXPIRED");
    }

    @Test
    @DisplayName("번역을 만들지 못하면 답을 기다리지 않고 바꾸지 않았다고 말로 알린다")
    void tellsWhenTranslationFails() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        when(ai.ask(any(), any(), any())).thenThrow(new ApiException(ErrorCode.AI_FAILED));

        var id = say("눕혔다는 기절이야").path("command_id").asString();

        var notice = notices.poll(5, TimeUnit.SECONDS);
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(id);
        assertThat(notice.at("/data/reply/text").asString()).startsWith("번역을 만들지 못해서");
        assertOutcome(say("응", id), "cancelled", "CONFIRM_EXPIRED");
        assertThat(savedTerms()).isEmpty();
    }

    @Test
    @DisplayName("묻는 사이 다른 사람이 같은 용어를 바꿨으면 덮어쓰지 않는다")
    void doesNotOverwriteNewerTerm() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});
        var id = say("눕혔다는 기절이야").path("command_id").asString();
        db.update(
                """
                INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, translations)
                VALUES (?, 'p_2', 'pubg', '눕혔다', 'ko', '{"en": "downed"}')
                """,
                ROOM);

        var failed = say("응", id);

        assertOutcome(failed, "failed", "TERM_CONFLICT");
        assertThat(reply(failed)).startsWith("그사이 다른 사람이");
        assertThat(savedTerms())
                .singleElement()
                .satisfies(it -> assertThat(it).containsEntry("created_by", "p_2"));
    }

    @Test
    @DisplayName("묻는 사이 번역은 그대로 두고 뜻만 바꿨어도 덮어쓰지 않는다")
    void doesNotOverwriteNewerMeaning() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});
        db.update(
                """
                INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, meaning, translations)
                VALUES (?, 'p_2', 'pubg', '눕혔다', 'ko', '처치', '{"en": "downed"}')
                """,
                ROOM);
        var id = say("눕혔다는 기절이야").path("command_id").asString();
        db.update("UPDATE room_terms SET meaning = '쓰러짐' WHERE room_id = ?", ROOM);

        assertOutcome(say("응", id), "failed", "TERM_CONFLICT");
        assertThat(savedTerms())
                .singleElement()
                .satisfies(it -> assertThat(it).containsEntry("meaning", "쓰러짐"));
    }

    @Test
    @DisplayName("번역할 하루 횟수가 모자라면 묻지 않고 바로 알린다")
    void doesNotAskWithoutQuotaForTranslations() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});
        // 해석에 한 번 쓰고 나면 번역 세 개 가운데 둘만 만들 수 있다.
        quota.use("u_44", 97);

        var response = say("눕혔다는 기절이야");

        assertOutcome(response, "rejected", "AI_LIMIT_REACHED");
        assertThat(screen.stream().map(it -> it.path("type").asString()))
                .doesNotContain("agent.confirm_request");
        verify(ai, times(0)).ask(any(), any(), any());
        // 만들지 못한 번역은 세지 않아, 한 번이면 되는 명령은 아직 쓸 수 있다.
        quota.use("u_44", 2);
    }

    @Test
    @DisplayName("해석하는 동안 동의를 거뒀으면 용어를 번역하려고 보내지 않는다")
    void doesNotTranslateAfterConsentIsWithdrawn() throws Exception {
        openGlossary();
        translates(() -> {});
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenAnswer(call -> {
                    db.update(
                            "UPDATE users SET ai_processing_consent = false WHERE user_id = 'u_44'");
                    return Optional.of(new TermCommand("눕혔다", "기절"));
                });

        var id = say("눕혔다는 기절이야").path("command_id").asString();

        var notice = notices.poll(5, TimeUnit.SECONDS);
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(id);
        verify(ai, times(0)).ask(any(), any(), any());
        assertOutcome(say("응", id), "cancelled", "CONFIRM_EXPIRED");
        assertThat(savedTerms()).isEmpty();
    }

    @Test
    @DisplayName("화면에서 거절하면 뒤이어 “응”이라고 말해도 저장하지 않는다")
    void keepsScreenRejectionFirst() throws Exception {
        openGlossary();
        understandsTerm("눕혔다", "기절");
        translates(() -> {});
        var id = say("눕혔다는 기절이야").path("command_id").asString();

        answerOnScreen(mine, id, "no");

        assertOutcome(say("응", id), "cancelled", "CONFIRM_EXPIRED");
        assertThat(savedTerms()).isEmpty();
    }

    @Test
    @DisplayName("용어집에 등록한 별명을 해석에 쓰고, 되물은 뒤에는 AI 없이 별명으로 답을 알아듣는다")
    void findsPlayerByAlias() throws Exception {
        // 회원은 닉네임을 바꿨어도 회원 ID 로 찾고, 게스트는 닉네임으로 찾는다.
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES ('u_44_2', 'Alex', '0045')");
        db.update(
                "UPDATE participants SET user_id = 'u_44_2', guest_id = NULL WHERE participant_id = 'p_2' AND room_id = ?",
                ROOM);
        db.update(
                """
                INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, translations,
                    alias_nickname, alias_user_id)
                VALUES (?, 'p_1', NULL, '찬영', 'ko', '{"en": "옛 닉네임"}', '옛 닉네임', 'u_44_2'),
                       (?, 'p_1', NULL, '하늘', 'ko', '{"en": "소희"}', '소희', NULL),
                       (?, 'p_1', NULL, '바다', 'ko', '{"en": "나간 사람"}', '나간 사람', NULL)
                """,
                ROOM,
                ROOM,
                ROOM);
        understands(aimedAt(null));
        when(interpreter.candidates(any(), any(), any(), any()))
                .thenThrow(new IllegalStateException());

        var question = say("소리 줄여 줘");

        verify(interpreter)
                .interpret(
                        any(),
                        any(),
                        any(),
                        any(),
                        eq(Map.of("p_2", List.of("찬영"), "p_3", List.of("하늘"))));
        var guest = say("하늘", question.path("command_id").asString());
        assertOutcome(guest, "done", null);
        assertThat(reply(guest)).isEqualTo("소희 소리를 줄였어요.");
        var member = say("찬영", say("소리 줄여 줘").path("command_id").asString());
        assertOutcome(member, "done", null);
        assertThat(reply(member)).isEqualTo("Alex 소리를 줄였어요.");
    }
}
