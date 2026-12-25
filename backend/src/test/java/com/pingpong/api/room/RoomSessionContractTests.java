package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokens;
import com.pingpong.api.consent.Consents;
import com.pingpong.api.room.FakeRoomSession.Event;
import com.pingpong.api.room.FakeRoomSession.JoinInput;
import com.pingpong.api.room.FakeRoomSession.Presence;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.json.JsonMapper;

class RoomSessionContractTests {
    private static final JsonMapper JSON =
            JsonMapper.builder()
                    .propertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
                    .build();

    private final JoinInput input = fixture("join.request", JoinInput.class);
    private final RoomParticipant participant = fixture("participant", RoomParticipant.class);
    private final FakeRoomSession session =
            new FakeRoomSession(fixture("tokens", RoomTokens.class));
    private final Presence joined = fixture("presence.joined", Presence.class);
    private final Presence left = fixture("presence.left", Presence.class);

    @Test
    @DisplayName("저장 후 발급한 입장 응답의 방 토큰으로 같은 참여자를 찾는다")
    void issuesTokensAfterSavingParticipant() {
        assertThat(input.user()).isEqualTo(new CurrentUser(CurrentUser.Type.GUEST, null, "g_1"));
        assertThat(input.nickname()).isEqualTo("플레이어1");
        assertThatIllegalStateException().isThrownBy(() -> session.issueTokens("r_7", "p_1"));
        var response = session.joinRoom(input);
        assertThat(JSON.<JsonNode>valueToTree(response))
                .isEqualTo(
                        JSON.readTree(Path.of("../contracts/room.entry.response.json").toFile()));
        assertThat(session.find(response.roomToken())).contains(participant);
        assertThat(session.find(response.livekitToken())).isEmpty();
        assertThat(session.find(response.roomToken()).filter(p -> p.roomId().equals("r_2")))
                .isEmpty();
        assertThat(JSON.<JsonNode>valueToTree(Map.of("active", session.isActive("r_7", "p_1"))))
                .isEqualTo(fixture("active", JsonNode.class));
    }

    @Test
    @DisplayName("목소리 샘플과 대화 기록을 거절해도 기본 음성으로 입장한다")
    void joinsWithDefaultVoiceWithoutOptionalConsents() {
        assertThat(input.request().consents()).isEqualTo(new Consents(true, false, false));
        assertThat(input.request().voiceSampleId()).isNull();
        var response = session.joinRoom(input);
        assertThat(session.find(response.roomToken())).contains(participant);

        var state = JSON.readTree(Path.of("../contracts/redis/state.json").toFile());
        assertThat(state.required("room_id").asString()).isEqualTo(response.roomId());
        var speaker =
                state.required("participants").values().stream()
                        .filter(person ->
                                person.required("participant_id")
                                        .asString()
                                        .equals(response.participantId()))
                        .findFirst()
                        .orElseThrow();
        assertThat(speaker.required("voice_clone_on").asBoolean()).isFalse();
        assertThat(speaker.required("voice_sample_id").isNull()).isTrue();
        assertThat(speaker.required("default_voice_id").asString()).isEqualTo("default_01");
        assertThat(speaker.required("transcript_consent").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("AI 처리 동의가 없으면 참여자 저장과 토큰 발급을 막고 동의 후 입장을 허용한다")
    void rejectsMissingConsentBeforeSaving() {
        for (var refused :
                new Consents[] {
                    new Consents(false, true, false), new Consents(null, true, false), null
                }) {
            assertThatIllegalArgumentException()
                    .isThrownBy(() -> session.joinRoom(withConsents(refused)));
            assertThat(session.isActive("r_7", "p_1")).isFalse();
            assertThat(session.find(fixture("tokens", RoomTokens.class).roomToken())).isEmpty();
        }
        var response = session.joinRoom(withConsents(new Consents(true, true, false)));
        assertThat(session.find(response.roomToken())).contains(participant);
        assertThat(session.isActive("r_7", "p_1")).isTrue();
    }

    @Test
    @DisplayName("선택 동의도 거절 여부를 전송해야 한다")
    void requiresExplicitConsentChoices() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> session.joinRoom(withConsents(new Consents(true, null, false))));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> session.joinRoom(withConsents(new Consents(true, false, null))));
        assertThat(session.isActive("r_7", "p_1")).isFalse();
    }

    private JoinInput withConsents(Consents consents) {
        var request = input.request();
        var changed =
                new JoinRoomRequest(request.speakLang(), request.listenLang(), consents, null);
        return new JoinInput(input.roomId(), input.user(), input.nickname(), changed);
    }

    @Test
    @DisplayName("같은 세션에 다른 방을 등록해도 기존 토큰의 소유자는 바뀌지 않는다")
    void rejectsSecondRegistration() {
        var response = session.joinRoom(input);
        assertThatIllegalStateException()
                .isThrownBy(() ->
                        session.joinRoom(
                                new JoinInput(
                                        "r_2", input.user(), input.nickname(), input.request())));
        assertThat(session.find(response.roomToken())).contains(participant);
    }

    @Test
    @DisplayName("입장과 퇴장 웹훅을 한 번씩만 반영하고 늦은 입장과 API 퇴장을 무시한다")
    void webhookLeavesFirst() {
        var response = session.joinRoom(input);
        assertThat(joined.event()).isEqualTo(Event.JOINED);
        assertThat(joined.occurredAt()).isBefore(left.occurredAt());
        assertThat(session.handlePresence(joined)).isTrue();
        assertThat(session.handlePresence(joined)).isFalse();
        assertThat(JSON.<JsonNode>valueToTree(Map.of("changed", session.handlePresence(left))))
                .isEqualTo(fixture("changed", JsonNode.class));
        assertThat(session.handlePresence(left)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isTrue();
        assertThat(session.find(response.roomToken())).contains(participant);
        assertThat(session.confirmDisconnect(left)).isTrue();
        assertThat(session.leave("r_7", "p_1")).isFalse();
        assertThat(session.handlePresence(joined)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isFalse();
        assertThat(session.find(response.roomToken())).isEmpty();
    }

    @Test
    @DisplayName("재접속하면 이전 연결 끊김 알림과 퇴장 확정 요청이 와도 토큰을 유지한다")
    void reconnectedBeforeConfirmation() {
        var response = session.joinRoom(input);
        assertThat(session.handlePresence(joined)).isTrue();
        assertThat(session.handlePresence(left)).isTrue();
        var rejoined = new Presence("r_7", "p_1", Event.JOINED, left.occurredAt().plusSeconds(1));
        assertThat(session.handlePresence(rejoined)).isTrue();
        assertThat(session.handlePresence(left)).isFalse();
        assertThat(session.confirmDisconnect(left)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isTrue();
        assertThat(session.find(response.roomToken())).contains(participant);
    }

    @Test
    @DisplayName("재접속 알림이 이전 연결 끊김보다 먼저 도착해도 참여 상태와 토큰을 유지한다")
    void ignoresDelayedDisconnectAfterRejoin() {
        var response = session.joinRoom(input);
        var rejoined = new Presence("r_7", "p_1", Event.JOINED, left.occurredAt().plusSeconds(1));
        assertThat(session.handlePresence(joined)).isTrue();
        assertThat(session.handlePresence(rejoined)).isFalse();
        assertThat(session.handlePresence(left)).isFalse();
        assertThat(session.confirmDisconnect(left)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isTrue();
        assertThat(session.find(response.roomToken())).contains(participant);
    }

    @Test
    @DisplayName("더 늦은 시각의 끊김 알림이 중복 도착해도 첫 알림으로 퇴장을 확정한다")
    void keepsFirstDisconnectPending() {
        var response = session.joinRoom(input);
        var duplicate = new Presence("r_7", "p_1", Event.LEFT, left.occurredAt().plusSeconds(2));
        var delayed = new Presence("r_7", "p_1", Event.JOINED, left.occurredAt().plusSeconds(1));
        assertThat(session.handlePresence(joined)).isTrue();
        assertThat(session.handlePresence(left)).isTrue();
        assertThat(session.handlePresence(duplicate)).isFalse();
        assertThat(session.handlePresence(delayed)).isFalse();
        assertThat(session.confirmDisconnect(left)).isTrue();
        assertThat(session.confirmDisconnect(duplicate)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isFalse();
        assertThat(session.find(response.roomToken())).isEmpty();
    }

    @Test
    @DisplayName("API 퇴장 뒤 첫 입장 알림이 늦게 와도 참여 상태와 토큰을 복구하지 않는다")
    void apiLeavesFirst() {
        var response = session.joinRoom(input);
        assertThat(session.leave("r_7", "p_1")).isTrue();
        assertThat(session.handlePresence(joined)).isFalse();
        assertThat(session.handlePresence(left)).isFalse();
        assertThat(session.isActive("r_7", "p_1")).isFalse();
        assertThat(session.find(response.roomToken())).isEmpty();
    }

    @Test
    @DisplayName("API와 연결 끊김 확정이 동시에 퇴장시켜도 한 번만 반영하고 방 토큰을 무효화한다")
    void leavesOnceWhenApiAndWebhookRace() throws Exception {
        var response = session.joinRoom(input);
        assertThat(session.handlePresence(joined)).isTrue();
        assertThat(left.event()).isEqualTo(Event.LEFT);
        assertThat(session.handlePresence(left)).isTrue();
        var start = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var api =
                    executor.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return session.leave(response.roomId(), response.participantId());
                    });
            var webhook =
                    executor.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return session.confirmDisconnect(left);
                    });
            assertThat(api.get(10, TimeUnit.SECONDS))
                    .isNotEqualTo(webhook.get(10, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
        }
        assertThat(session.isActive(response.roomId(), response.participantId())).isFalse();
        assertThat(session.find(response.roomToken())).isEmpty();
    }

    @Test
    @DisplayName("다른 방과 미등록 참여자의 퇴장은 현재 참여자에게 영향을 주지 않는다")
    void ignoresUnknownParticipants() {
        var response = session.joinRoom(input);
        assertIgnored("r_2", "p_1");
        assertIgnored("r_7", "p_2");
        assertThat(session.isActive("r_7", "p_1")).isTrue();
        assertThat(session.find(response.roomToken())).contains(participant);
    }

    private void assertIgnored(String roomId, String participantId) {
        assertThat(session.isActive(roomId, participantId)).isFalse();
        var event = new Presence(roomId, participantId, Event.LEFT, left.occurredAt());
        assertThat(session.handlePresence(event)).isFalse();
        session.revoke(roomId, participantId);
    }

    private static <T> T fixture(String name, Class<T> type) {
        return JSON.readValue(Path.of("../contracts/room", name + ".json").toFile(), type);
    }
}
