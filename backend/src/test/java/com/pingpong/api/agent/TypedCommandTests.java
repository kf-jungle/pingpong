package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.agent.VoiceCommandInterpreter.Command;
import com.pingpong.api.agent.VoiceCommandInterpreter.CreateRoomCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteFriendCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.ListenCommand;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** 입력창에 적은 명령과, 말과 글로 함께 쓰는 새 명령 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "VOICE_CLONE_WORKER_TOKEN=" + CommandTestRoom.WORKER,
            "pingpong.voice-command.answer-wait=1s",
            "pingpong.typed-command.answer-wait=3s",
            "pingpong.voice-command.result-wait=500ms",
            "pingpong.friend-invite-command.enabled=true"
        })
class TypedCommandTests extends CommandTestRoom {

    @Autowired PendingCommands pending;

    /** 답하지 않은 질문이 남아 있으면 다음 시험의 화면에 끝났다는 알림이 온다. */
    @AfterEach
    void endQuestion() {
        var held = pending.find(new RoomParticipant(ROOM, "p_1"));
        if (held != null) pending.take(held);
    }

    @AfterEach
    void removeFriends() {
        db.update(
                "UPDATE participants SET user_id = NULL, guest_id = 'g_3' WHERE participant_id = 'p_3'");
        db.update("DELETE FROM channels WHERE type IN ('direct', 'group')");
        db.update("DELETE FROM users WHERE user_id LIKE 'u_f%'");
    }

    private HttpResponse<String> post(String participantId, String body) throws Exception {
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

    private JsonNode type(String participantId, String eventId, String text, String commandId)
            throws Exception {
        var body = (ObjectNode) json.readTree(contract("agent/message.request.json"));
        body.put("event_id", eventId + System.identityHashCode(this));
        body.put("command_id", commandId);
        body.put("text", text);
        var response = post(participantId, body.toString());
        assertThat(response.statusCode()).isEqualTo(200);
        return json.readTree(response.body());
    }

    private JsonNode type(String text, String commandId) throws Exception {
        return type("p_1", "t_" + events.incrementAndGet(), text, commandId);
    }

    private JsonNode type(String text) throws Exception {
        return type(text, null);
    }

    private void understandsAs(Command command) {
        when(interpreter.interpret(any(), any(), any(), any(), any()))
                .thenReturn(Optional.of(command));
    }

    private void drafts(String game, String name) {
        when(ai.ask(eq(RoomDraftService.Draft.class), any(), any(), any()))
                .thenReturn(
                        new RoomDraftService.Draft(
                                Optional.ofNullable(game),
                                Optional.empty(),
                                Optional.of(2),
                                Optional.empty(),
                                name));
    }

    private void befriend(String id, String nickname, String tag) {
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES (?, ?, ?)", id, nickname, tag);
        db.update(
                "INSERT INTO friendships (user_low_id, user_high_id) VALUES (LEAST(?, 'u_44' COLLATE \"C\"), GREATEST(?, 'u_44' COLLATE \"C\"))",
                id,
                id);
    }

    private List<String> invited() {
        return db.queryForList(
                "SELECT receiver_id FROM friend_invites WHERE sender_id = 'u_44'", String.class);
    }

    /** 오늘 쓴 AI 횟수. 한 번도 세지 않았으면 비어 있다. */
    private List<String> aiUsage() {
        var keys = redis.keys("ai_usage:*");
        return keys.isEmpty() ? List.of() : redis.opsForValue().multiGet(keys);
    }

    private static JsonNode withoutCommandId(JsonNode event) {
        return ((ObjectNode) event.deepCopy()).without("command_id");
    }

    private void nothingMoreOnScreen() throws Exception {
        assertThat(screen.poll(300, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    @DisplayName("같은 요청이면 말과 글이 화면에 같은 명령을 보내고 같은 결과를 낸다")
    void doesTheSameByVoiceAndText() throws Exception {
        understands(aimedAt(2));

        say("Alex 소리 반으로 줄여 줘");
        var spokenCommand = nextOnScreen("client.command");
        var spokenResult = nextOnScreen("agent.reply");
        var response = type("Alex 소리 반으로 줄여 줘");
        var typedCommand = nextOnScreen("client.command");
        var typedResult = nextOnScreen("agent.reply");

        assertThat(withoutCommandId(typedCommand)).isEqualTo(withoutCommandId(spokenCommand));
        assertThat(withoutCommandId(typedResult)).isEqualTo(withoutCommandId(spokenResult));
        assertThat(response).isEqualTo(typedResult);
        assertThat(aiUsage()).containsExactly("2");
    }

    @Test
    @DisplayName("슬래시 명령은 계약 예시대로 답하고, 동의가 없어도 되며 AI 도 하루 횟수도 쓰지 않는다")
    void runsSlashCommandWithoutAi() throws Exception {
        db.update("UPDATE users SET ai_processing_version = 'account-v1' WHERE user_id = 'u_44'");
        db.update("UPDATE participants SET nickname = 'Jake' WHERE participant_id = 'p_2'");

        var response = type("/음량 Jake 40");

        var command = nextOnScreen("client.command");
        assertThat(command.at("/args/target_participant_id").asString()).isEqualTo("p_2");
        assertThat(command.at("/args/mode").asString()).isEqualTo("set");
        assertThat(command.at("/args/value").intValue()).isEqualTo(40);
        assertThat(withoutCommandId(response))
                .isEqualTo(
                        withoutCommandId(json.readTree(contract("agent/message.response.json"))));
        assertThat(aiUsage()).isEmpty();
        verifyNoInteractions(ai);
        verify(interpreter, never()).interpret(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("모르는 명령과 틀린 꼴은 쓴 사람에게만 까닭을 알리고 아무것도 하지 않는다")
    void explainsWrongSlashCommand() throws Exception {
        var unknown = type("/춤추기");
        assertOutcome(unknown, "rejected", "COMMAND_NOT_FOUND");
        assertThat(unknown.path("text").asString()).isEqualTo("그런 명령은 없어요.");

        for (var wrong : List.of("/음량 Alex", "/음량 Alex 300", "/용어 눕혔다", "/언어 프랑스어", "/방")) {
            var response = type(wrong);
            assertOutcome(response, "rejected", "INVALID_REQUEST");
            assertThat(response.path("text").asString()).startsWith("이렇게 적어 주세요: /");
        }

        nothingMoreOnScreen();
        verifyNoInteractions(ai, interpreter);
    }

    @Test
    @DisplayName("글로 물을 때는 고를 사람을 함께 보여 주고, 번호나 이름을 적으면 그 사람에게 실행한다")
    void asksWithList() throws Exception {
        var asked = type("/음소거");
        assertOutcome(asked, "clarifying", null);
        assertThat(asked.path("text").asString()).isEqualTo("누구 소리를 끌까요? 2번 Alex, 3번 소희");
        nextOnScreen("agent.reply");

        withoutValues();
        var done = type("3", asked.path("command_id").asString());

        assertOutcome(done, "done", null);
        assertThat(done.path("text").asString()).isEqualTo("소희 소리를 껐어요.");
        assertThat(nextOnScreen("client.command").at("/args/target_participant_id").asString())
                .isEqualTo("p_3");
        verifyNoInteractions(ai, interpreter);
    }

    @Test
    @DisplayName("글로 낸 질문은 말로 낸 질문보다 오래 기다리고, 시간이 지난 답은 실행하지 않는다")
    void waitsLongerForTypedAnswer() throws Exception {
        var asked = type("/음소거").path("command_id").asString();
        Thread.sleep(1300);
        withoutValues();
        assertOutcome(type("Alex", asked), "done", null);

        var late = type("/음소거").path("command_id").asString();
        Thread.sleep(3300);
        screen.clear();
        var expired = type("Alex", late);

        assertOutcome(expired, "cancelled", "CONFIRM_EXPIRED");
        assertThat(expired.path("text").asString()).isEqualTo("답할 시간이 지났어요. 다시 적어 주세요.");
        nothingMoreOnScreen();
    }

    @Test
    @DisplayName("말로 물은 질문에 글로 답하면 실행하고, 워커에 질문이 끝났다고 알린다")
    void answersSpokenQuestionByText() throws Exception {
        understands(aimedAt(null, MUTE));
        withoutValues();
        var commandId = say("소리 꺼 줘").path("command_id").asString();

        assertOutcome(type("Alex", commandId), "done", null);

        var notice = notices.poll(3, TimeUnit.SECONDS);
        assertThat(notice).isNotNull();
        assertThat(notice.path("type").asString()).isEqualTo("agent.pending_ended");
        assertThat(notice.at("/data/command_id").asString()).isEqualTo(commandId);
        assertThat(say("3번", commandId).path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
    }

    @Test
    @DisplayName("질문 중에 답이 아닌 글을 적으면 앞의 질문을 끝내고 새 명령으로 처리한다")
    void treatsOtherTextAsNewCommand() throws Exception {
        var asked = type("/음소거").path("command_id").asString();
        nextOnScreen("agent.reply");

        var code = type("/코드", asked);

        assertOutcome(code, "done", null);
        assertThat(code.path("name").asString()).isEqualTo("get_invite_code");
        var ended = nextOnScreen("agent.reply");
        assertThat(ended.path("command_id").asString()).isEqualTo(asked);
        assertThat(ended.path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        // 글로 낸 질문은 워커가 모른다.
        assertThat(notices.poll(300, TimeUnit.MILLISECONDS)).isNull();
    }

    @Test
    @DisplayName("같은 요청을 겹쳐 보내도 한 번만 실행하고 같은 응답을 돌려준다")
    void runsSameRequestOnce() throws Exception {
        var first = CompletableFuture.supplyAsync(() -> unchecked("/음량 Alex 40"));
        var second = CompletableFuture.supplyAsync(() -> unchecked("/음량 Alex 40"));

        assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo(second.get(5, TimeUnit.SECONDS));
        nextOnScreen("client.command");
        nextOnScreen("agent.reply");
        nothingMoreOnScreen();
    }

    private JsonNode unchecked(String text) {
        try {
            return type("p_1", "same", text, null);
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }

    @Test
    @DisplayName("게스트도 자기 화면에서 쓰고, 입장 정보가 없거나 글이 비었으면 받지 않는다")
    void checksWhoAndWhat() throws Exception {
        var guest = type("p_2", "guest", "/코드", null);
        assertOutcome(guest, "rejected", "FORBIDDEN");
        assertThat(screen).isEmpty();

        assertThat(post("nobody", "{\"event_id\":\"e\",\"command_id\":null,\"text\":\"/코드\"}"))
                .returns(401, HttpResponse::statusCode);
        for (var text : List.of("", "  ", "가".repeat(201))) {
            var body = json.createObjectNode().put("event_id", "e").put("text", text);
            assertThat(post("p_1", body.toString()).statusCode()).isEqualTo(422);
        }
    }

    @Test
    @DisplayName("통화 중에 방을 만들면 지금 방에서 나간다고 묻고, 승인을 두 번 보내도 한 번만 옮긴다")
    void movesToNewRoomOnce() throws Exception {
        understandsAs(new CreateRoomCommand("배그 듀오 방 만들어 줘"));
        drafts("pubg", "배그 듀오");
        withoutValues();

        var asked = type("배그 듀오 방 만들어 줘");

        var example =
                json.readTree(contract("websocket/agent.confirm_request.create_room.json"))
                        .path("data");
        var shown = nextOnScreen("agent.confirm_request");
        assertThat(withoutCommandId(shown)).isEqualTo(withoutCommandId(example));
        assertOutcome(asked, "needs_confirm", null);
        assertThat(asked.path("values")).isEqualTo(example.path("values"));
        // 승인하기 전에는 화면에 아무것도 시키지 않는다.
        nothingMoreOnScreen();

        var commandId = asked.path("command_id").asString();
        answerOnScreen(mine, commandId, "yes");
        answerOnScreen(mine, commandId, "yes");

        var command = nextOnScreen("client.command");
        assertThat(withoutCommandId(command))
                .isEqualTo(
                        withoutCommandId(
                                json.readTree(contract("websocket/client.command.create_room.json"))
                                        .path("data")));
        assertThat(nextOnScreen("agent.reply").path("state").asString()).isEqualTo("done");
        assertThat(type("응", commandId).path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        nothingMoreOnScreen();
        // 해석 한 번, 초안 한 번
        assertThat(aiUsage()).containsExactly("2");
    }

    @Test
    @DisplayName("새 방을 말로 부탁해도 같은 확인을 받고, 취소하거나 답이 없으면 나가지 않는다")
    void staysWithoutYes() throws Exception {
        understandsAs(new CreateRoomCommand("배그 듀오 방 만들어 줘"));
        drafts("pubg", "배그 듀오");

        var asked = say("배그 듀오 방 만들어 줘");
        assertThat(reply(asked)).isEqualTo("지금 방에서 나가고 ‘배그 듀오’ 방을 새로 만들까요?");
        nextOnScreen("agent.confirm_request");
        var no = say("아니", asked.path("command_id").asString());
        assertOutcome(no, "cancelled", null);
        nextOnScreen("agent.reply");

        say("배그 듀오 방 만들어 줘");
        nextOnScreen("agent.confirm_request");
        assertThat(nextOnScreen("agent.reply").path("code").asString())
                .isEqualTo("CONFIRM_EXPIRED");
        nothingMoreOnScreen();
    }

    @Test
    @DisplayName("방을 만들 게임을 말하지 않으면 먼저 묻고, 별명으로 답해도 알아듣는다")
    void asksGameForNewRoom() throws Exception {
        drafts(null, "듀오 구함");

        var asked = type("/방 듀오 구함");
        assertOutcome(asked, "clarifying", null);
        assertThat(asked.path("text").asString()).startsWith("어떤 게임을 할까요? 1번 배틀그라운드, 2번 발로란트");

        var confirm = type("발로", asked.path("command_id").asString());

        assertOutcome(confirm, "needs_confirm", null);
        assertThat(confirm.at("/values/game").asString()).isEqualTo("valorant");
        // 슬래시 명령은 해석하지 않으므로 초안만 센다.
        assertThat(aiUsage()).containsExactly("1");
        verify(interpreter, never()).interpret(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("초안과 번역은 AI 가 만들므로 슬래시 명령이어도 동의를 확인한다")
    void checksConsentForAiBackedSlashCommands() throws Exception {
        db.update("UPDATE users SET ai_processing_version = 'account-v1' WHERE user_id = 'u_44'");

        assertOutcome(type("/방 배그 듀오"), "rejected", "CONSENT_REQUIRED");
        assertOutcome(type("/용어 눕혔다 = 기절"), "rejected", "CONSENT_REQUIRED");
        assertOutcome(type("배그 듀오 방 만들어 줘"), "rejected", "CONSENT_REQUIRED");

        verifyNoInteractions(ai, interpreter);
        assertThat(aiUsage()).isEmpty();
    }

    @Test
    @DisplayName("들을 언어는 묻지 않고 화면에서 바로 바꾸고, 이미 그 언어면 그대로 둔다")
    void changesListenLanguage() throws Exception {
        understandsAs(new ListenCommand(Optional.of(Lang.EN)));
        withoutValues();

        var done = type("영어로 들을래");

        assertThat(withoutCommandId(nextOnScreen("client.command")))
                .isEqualTo(
                        withoutCommandId(
                                json.readTree(
                                                contract(
                                                        "websocket/client.command.set_listen_lang.json"))
                                        .path("data")));
        assertOutcome(done, "done", null);
        assertThat(done.path("text").asString()).isEqualTo("이제 영어로 들려드릴게요.");
        nextOnScreen("agent.reply");

        var already = type("/언어 한국어");
        assertThat(already.path("text").asString()).isEqualTo("이미 한국어로 듣고 있어요.");
        assertThat(nextOnScreen("agent.reply").path("state").asString()).isEqualTo("done");
        nothingMoreOnScreen();
    }

    @Test
    @DisplayName("들을 언어를 말하지 않으면 묻고, 화면이 저장하지 못하면 바꿨다고 하지 않는다")
    void asksListenLanguage() throws Exception {
        understandsAs(new ListenCommand(Optional.empty()));
        var asked = say("다른 언어로 들을래");
        assertThat(reply(asked)).isEqualTo("어떤 언어로 들려드릴까요?");

        screenResult =
                "{\"type\":\"client.command_result\",\"data\":{\"command_id\":\"cmd_2\",\"ok\":false,\"values\":null,\"code\":\"RESULT_UNKNOWN\"}}";
        assertOutcome(say("일본어", asked.path("command_id").asString()), "failed", "RESULT_UNKNOWN");
    }

    @Test
    @DisplayName("친구 초대는 이름을 확인받은 뒤 보내고, 두 번 승인해도 하나만 보낸다")
    void invitesFriendOnce() throws Exception {
        befriend("u_f1", "Mina", "0427");
        befriend("u_f2", "준호", "0001");

        var asked = type("/초대 Mina");

        assertThat(withoutCommandId(nextOnScreen("agent.confirm_request")))
                .isEqualTo(
                        withoutCommandId(
                                json.readTree(
                                                contract(
                                                        "websocket/agent.confirm_request.invite_friend.json"))
                                        .path("data")));
        assertThat(invited()).isEmpty();

        var commandId = asked.path("command_id").asString();
        answerOnScreen(mine, commandId, "yes");
        answerOnScreen(mine, commandId, "yes");

        var done = nextOnScreen("agent.reply");
        assertThat(done.path("text").asString()).isEqualTo("Mina 님에게 초대를 보냈어요.");
        nothingMoreOnScreen();
        assertThat(invited()).containsExactly("u_f1");
    }

    @Test
    @DisplayName("부를 친구가 분명하지 않으면 번호로 고르게 하고, 취소하면 보내지 않는다")
    void asksWhichFriend() throws Exception {
        befriend("u_f1", "Mina", "0427");
        befriend("u_f2", "민재", "0001");
        befriend("u_f3", "민재", "0002");
        understandsAs(new InviteFriendCommand(Optional.of("미나")));

        // 글자가 다르면 비슷한 이름으로 짐작하지 않는다.
        var unknown = type("미나 초대해 줘");
        assertOutcome(unknown, "clarifying", null);
        assertThat(unknown.path("text").asString())
                .startsWith("누구를 초대할까요?")
                .contains("Mina#0427", "민재#0001", "민재#0002");

        var same = type("민재", unknown.path("command_id").asString());
        assertOutcome(same, "clarifying", null);
        assertThat(same.path("text").asString())
                .contains("민재#0001", "민재#0002")
                .doesNotContain("Mina");

        var number = same.path("text").asString().replaceFirst(".*?([0-9])번 민재#0002.*", "$1");
        var confirm = type(number, same.path("command_id").asString());
        assertOutcome(confirm, "needs_confirm", null);
        assertThat(confirm.at("/values/tag").asString()).isEqualTo("0002");

        assertOutcome(type("취소", confirm.path("command_id").asString()), "cancelled", null);
        assertThat(invited()).isEmpty();
    }

    @Test
    @DisplayName("이미 이 방에 있는 친구, 친구가 없는 사람, 게스트는 초대를 보내지 않고 까닭을 알린다")
    void explainsWhenInviteIsPointless() throws Exception {
        assertThat(type("/초대 Mina").path("text").asString()).isEqualTo("아직 친구가 없어요.");

        befriend("u_f1", "Mina", "0427");
        db.update(
                "UPDATE participants SET user_id = 'u_f1', guest_id = NULL WHERE participant_id = 'p_3'");
        assertThat(type("/초대 Mina").path("text").asString()).isEqualTo("Mina 님은 이미 이 방에 있어요.");

        var guest = type("p_2", "guest_invite", "/초대 Mina", null);
        assertOutcome(guest, "rejected", "FORBIDDEN");
        assertThat(invited()).isEmpty();
    }

    @Test
    @DisplayName("알아듣지 못한 문장은 한 번 세고, 할 수 있는 명령을 보는 법을 알려 준다")
    void explainsUnknownSentence() throws Exception {
        when(interpreter.interpret(any(), any(), any(), any(), any())).thenReturn(Optional.empty());

        var response = type("오늘 날씨 어때");

        assertOutcome(response, "rejected", "COMMAND_NOT_FOUND");
        assertThat(response.path("text").asString()).contains("‘/’");
        assertThat(aiUsage()).containsExactly("1");
        verify(interpreter, times(1)).interpret(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("명령 목록은 로그인 없이 네 언어의 이름과 쓰는 법을 계약 예시대로 준다")
    void listsSlashCommands() throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/api/v1/agent/commands"))
                        .build();
        JsonNode commands;
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            commands = json.readTree(response.body()).path("commands");
        }

        var listed = commands.valueStream().toList();
        assertThat(listed)
                .containsAll(
                        json.readTree(contract("agent/commands.response.json"))
                                .path("commands")
                                .valueStream()
                                .toList());
        assertThat(listed.stream().map(it -> it.path("command").asString()))
                .contains("invite_friend");
        assertThat(listed)
                .allSatisfy(it ->
                        assertThat(it.path("names").propertyNames())
                                .containsExactlyInAnyOrder("ko", "en", "ja", "zh"));
    }
}
