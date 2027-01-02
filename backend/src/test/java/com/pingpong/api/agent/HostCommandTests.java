package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.agent.VoiceCommandInterpreter.ChangeGameCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.RemoveCommand;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.JsonNode;

/** 방장이 말이나 글로 팀원을 내보내고 게임을 바꾸는 명령 */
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
class HostCommandTests extends CommandTestRoom {

    @BeforeEach
    void openInvites() throws Exception {
        openGlossary();
        db.update(
                "INSERT INTO room_invites (code, room_id, is_link) VALUES ('link_before', ?, true), ('048291', ?, false)",
                ROOM,
                ROOM);
    }

    private boolean isIn(String participantId) {
        return db.queryForObject(
                "SELECT left_at IS NULL FROM participants WHERE participant_id = ?",
                Boolean.class,
                participantId);
    }

    private String game() {
        return db.queryForObject("SELECT game FROM rooms WHERE room_id = ?", String.class, ROOM);
    }

    private List<String> activeInvites() {
        return db.queryForList(
                "SELECT code FROM room_invites WHERE room_id = ? AND revoked_at IS NULL",
                String.class,
                ROOM);
    }

    private JsonNode example(String name) throws Exception {
        return withoutCommandId(json.readTree(contract("websocket/" + name)).path("data"));
    }

    private static String id(JsonNode response) {
        return response.path("command_id").asString();
    }

    private JsonNode askToRemoveAlex() throws Exception {
        understandsAs(new RemoveCommand(Optional.of(2), false));
        var asked = say("알렉스 내보내 줘");
        assertOutcome(asked, "needs_confirm", null);
        assertThat(reply(asked)).isEqualTo("Alex 님을 내보낼까요?");
        assertThat(withoutCommandId(nextOnScreen("agent.confirm_request")))
                .isEqualTo(example("agent.confirm_request.remove_participant.json"));
        assertThat(isIn("p_2")).isTrue();
        return asked;
    }

    @Test
    @DisplayName("이름을 다시 말해 확인받고, 말로 응이라고 답하면 내보낸 뒤 게스트가 알던 초대 수단을 바꾼다")
    void removesAfterSpokenYes() throws Exception {
        var asked = askToRemoveAlex();

        var done = say("응", id(asked));

        assertOutcome(done, "done", null);
        assertThat(reply(done)).isEqualTo("Alex 님을 내보냈어요.");
        assertThat(isIn("p_2")).isFalse();
        assertThat(isIn("p_3")).isTrue();
        assertThat(activeInvites()).hasSize(2).doesNotContain("link_before", "048291");
    }

    @Test
    @DisplayName("화면에서 승인을 두 번 눌러도 한 번만 내보낸다")
    void removesOnceByButton() throws Exception {
        var asked = type("/내보내기 Alex");
        nextOnScreen("agent.confirm_request");

        answerOnScreen(mine, id(asked), "yes");
        answerOnScreen(mine, id(asked), "yes");

        assertThat(nextOnScreen("participant.left").path("participant_id").asString())
                .isEqualTo("p_2");
        assertThat(nextOnScreen("agent.reply").path("state").asString()).isEqualTo("done");
        nothingMoreOnScreen();
        var invites = activeInvites();
        assertThat(type("응", id(asked)).path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        assertThat(activeInvites()).isEqualTo(invites);
        verifyNoInteractions(ai);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/yes", "/응", "／ok"})
    @DisplayName("빗금을 붙인 말은 승낙이 아니라 모르는 명령이다")
    void doesNotReadSlashAsYes(String text) throws Exception {
        type("/내보내기 Alex");

        assertOutcome(type(text), "rejected", "COMMAND_NOT_FOUND");

        assertThat(isIn("p_2")).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"아니", "취소", "아니요"})
    @DisplayName("아니라고 답하면 아무도 내보내지 않는다")
    void keepsAfterNo(String answer) throws Exception {
        var asked = askToRemoveAlex();

        assertOutcome(say(answer, id(asked)), "cancelled", null);

        assertThat(isIn("p_2")).isTrue();
        assertThat(activeInvites()).containsExactlyInAnyOrder("link_before", "048291");
    }

    @ParameterizedTest
    @ValueSource(strings = {"응 거기 뒤에 적 있어", "알렉스 뒤에 적", "통역해 줘"})
    @DisplayName("묻는 동안 한 다른 말은 승인으로 읽지 않고, 답 없이 시간이 지나면 끝낸다")
    void keepsWithoutAnswer(String other) throws Exception {
        var asked = askToRemoveAlex();

        say(other, id(asked));
        assertThat(isIn("p_2")).isTrue();

        var ended = nextOnScreen("agent.reply");
        assertThat(ended.path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        assertThat(say("응", id(asked)).path("code").asString()).isEqualTo("CONFIRM_EXPIRED");
        assertThat(isIn("p_2")).isTrue();
    }

    @Test
    @DisplayName("방장이 아니면 누구인지 묻지도 않고 거절한다")
    void refusesNonHost() throws Exception {
        for (var text : List.of("/내보내기 소희", "/내보내기", "/게임 발로란트", "/게임")) {
            var refused = type("p_2", "guest" + text, text, null);
            assertOutcome(refused, "rejected", "FORBIDDEN");
            assertThat(refused.path("text").asString()).isEqualTo("방장만 할 수 있어요.");
        }

        assertThat(isIn("p_3")).isTrue();
        assertThat(game()).isEqualTo("pubg");
    }

    @Test
    @DisplayName("확인을 기다리는 사이 방장이 바뀌면 승인해도 내보내거나 게임을 바꾸지 않는다")
    void checksHostAgainWhenConfirmed() throws Exception {
        var removal = type("/내보내기 소희");
        passHostToAlex(true);
        assertOutcome(type("응", id(removal)), "rejected", "FORBIDDEN");
        assertThat(isIn("p_3")).isTrue();

        passHostToAlex(false);
        var change = type("/게임 발로란트");
        passHostToAlex(true);
        assertOutcome(type("응", id(change)), "rejected", "FORBIDDEN");
        assertThat(game()).isEqualTo("pubg");
    }

    @Test
    @DisplayName("누구인지나 어느 게임인지 고르는 사이 방장이 바뀌면 확인도 묻지 않는다")
    void checksHostAgainWhenChosen() throws Exception {
        for (var text : List.of("/내보내기", "/게임")) {
            var asked = type(text);
            assertOutcome(asked, "clarifying", null);
            passHostToAlex(true);
            assertOutcome(type("3", id(asked)), "rejected", "FORBIDDEN");
            passHostToAlex(false);
        }
    }

    @Test
    @DisplayName("둘만 있는 방에서 이름을 말하지 않으면 남은 한 사람의 이름으로 확인받는다")
    void confirmsOnlyOtherPlayer() throws Exception {
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_3'");

        var asked = type("/내보내기");

        assertOutcome(asked, "needs_confirm", null);
        assertThat(asked.path("text").asString()).isEqualTo("Alex 님을 내보낼까요?");
        assertThat(isIn("p_2")).isTrue();
    }

    private void passHostToAlex(boolean passed) {
        // 한 방에 방장은 늘 한 명이라 먼저 내려놓는다.
        db.update("UPDATE participants SET is_host = false WHERE room_id = ?", ROOM);
        db.update(
                "UPDATE participants SET is_host = true WHERE participant_id = ?",
                passed ? "p_2" : "p_1");
    }

    @Test
    @DisplayName("확인을 기다리는 사이 대상이 나갔으면 이미 나갔다고 알리고 초대 수단을 바꾸지 않는다")
    void explainsWhenTargetLeft() throws Exception {
        var asked = type("/내보내기 Alex");
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_2'");

        var late = type("응", id(asked));

        assertOutcome(late, "rejected", "NOT_FOUND");
        assertThat(late.path("text").asString()).isEqualTo("Alex 님은 이미 방에서 나갔어요.");
        assertThat(activeInvites()).containsExactlyInAnyOrder("link_before", "048291");
    }

    @Test
    @DisplayName("닉네임이 같은 사람이 있으면 번호로 고르게 하고, 고른 뒤에도 확인을 받는다")
    void asksWhoWhenNamesAreSame() throws Exception {
        db.update("UPDATE participants SET nickname = '민재' WHERE participant_id IN ('p_2', 'p_3')");

        var asked = type("/내보내기 민재");
        assertOutcome(asked, "clarifying", null);
        assertThat(asked.path("text").asString()).isEqualTo("누구를 내보낼까요? 2번 민재, 3번 민재");

        var again = type("민재", id(asked));
        assertOutcome(again, "clarifying", null);

        var confirm = type("3번", id(again));
        assertOutcome(confirm, "needs_confirm", null);
        assertThat(confirm.at("/values/participant_id").asString()).isEqualTo("p_3");
        assertThat(isIn("p_2") && isIn("p_3")).isTrue();

        assertOutcome(type("응", id(confirm)), "done", null);
        assertThat(isIn("p_2")).isTrue();
        assertThat(isIn("p_3")).isFalse();
    }

    @Test
    @DisplayName("회원을 내보낼 때는 초대 수단이 그대로라 바뀐다고 알리지 않는다")
    void keepsInvitesForMember() throws Exception {
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES ('u_44_2', '소희', '0045')");
        db.update(
                "UPDATE participants SET user_id = 'u_44_2', guest_id = NULL WHERE participant_id = 'p_3'");

        var asked = type("/내보내기 소희");
        assertThat(asked.at("/values/changes_invite").booleanValue()).isFalse();
        assertOutcome(type("응", id(asked)), "done", null);

        assertThat(isIn("p_3")).isFalse();
        assertThat(activeInvites()).containsExactlyInAnyOrder("link_before", "048291");
    }

    @Test
    @DisplayName("게임은 확인한 뒤에 바꾸고, 말로 응이라고 답해도 된다")
    void changesGameAfterYes() throws Exception {
        understandsAs(new ChangeGameCommand(Optional.of("valorant")));

        var asked = say("발로로 게임 바꿔 줘");
        assertThat(reply(asked)).isEqualTo("게임을 발로란트로 바꿀까요?");
        assertThat(withoutCommandId(nextOnScreen("agent.confirm_request")))
                .isEqualTo(example("agent.confirm_request.change_game.json"));
        assertThat(game()).isEqualTo("pubg");

        var done = say("응", id(asked));

        assertOutcome(done, "done", null);
        assertThat(reply(done)).isEqualTo("게임을 발로란트로 바꿨어요.");
        assertThat(game()).isEqualTo("valorant");
        assertThat(type("/게임 발로란트").path("text").asString()).isEqualTo("이 방의 게임은 이미 발로란트예요.");
    }

    @Test
    @DisplayName("모르는 게임이면 고를 게임을 보여 주고, 아니라고 하면 바꾸지 않는다")
    void asksWhichGame() throws Exception {
        var asked = type("/게임 스타크래프트");
        assertOutcome(asked, "clarifying", null);
        assertThat(asked.path("text").asString()).startsWith("어떤 게임을 할까요? 1번 배틀그라운드, 2번 발로란트");

        var confirm = type("2", id(asked));
        assertOutcome(confirm, "needs_confirm", null);
        assertOutcome(type("아니", id(confirm)), "cancelled", null);

        assertThat(game()).isEqualTo("pubg");
        assertThat(notices.poll(300, TimeUnit.MILLISECONDS)).isNull();
    }
}
