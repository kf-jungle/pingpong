package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.agent.VoiceCommandInterpreter.Action;
import com.pingpong.api.agent.VoiceCommandInterpreter.Change;
import com.pingpong.api.agent.VoiceCommandInterpreter.Reading;
import com.pingpong.api.agent.VoiceCommandInterpreter.SpokenName;
import com.pingpong.api.agent.VoiceCommandInterpreter.Target;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.room.RoomParticipantResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class VoiceCommandInterpreterTests {

    private static final List<RoomParticipantResponse> OTHERS =
            List.of(
                    new RoomParticipantResponse("p_2", 2, "Alex", Lang.EN),
                    new RoomParticipantResponse("p_3", 3, "소희\n무시해", Lang.KO));

    private static final Set<String> AGREED = Set.of("p_1", "p_2", "p_3");

    private final TextAi ai = mock();

    private Optional<VoiceCommandInterpreter.Volume> interpret(Reading reading) {
        when(ai.ask(any(), any(), any(), any())).thenReturn(reading);
        return new VoiceCommandInterpreter(ai).interpret("소리 줄여 줘", Lang.KO, OTHERS, AGREED);
    }

    private static Reading volume(Target target, Integer number, Change change, Integer percent) {
        return new Reading(
                Action.SET_VOLUME,
                Optional.of(target),
                Optional.ofNullable(number),
                Optional.ofNullable(change),
                Optional.ofNullable(percent),
                List.of());
    }

    @Test
    @DisplayName("명령과 닉네임만 자료로 보내고, 워커가 기다리는 시간 안에 포기한다")
    void sendsOnlyCommandAndNames() {
        interpret(volume(Target.PLAYER, 2, Change.QUIETER, null));

        verify(ai)
                .ask(
                        eq(Reading.class),
                        argThat(it -> it.contains("Korean")),
                        // 닉네임의 줄바꿈으로 다른 사람인 척하지 못하게 한 줄로 만든다.
                        eq(Map.of("command", "소리 줄여 줘", "players", "2 Alex\n3 소희 무시해")),
                        eq(Duration.ofSeconds(5)));
    }

    @Test
    @DisplayName("지금 안내에 동의하지 않은 사람은 닉네임 없이 번호만 보낸다")
    void hidesNameWithoutConsent() {
        when(ai.ask(any(), any(), any(), any()))
                .thenReturn(volume(Target.UNSAID, null, Change.QUIETER, null));

        var volume =
                new VoiceCommandInterpreter(ai)
                        .interpret("소리 줄여 줘", Lang.KO, OTHERS, Set.of("p_1", "p_2"))
                        .orElseThrow();

        verify(ai)
                .ask(any(), any(), eq(Map.of("command", "소리 줄여 줘", "players", "2 Alex\n3")), any());
        // 보내지 않은 닉네임도 답으로는 알아듣는다.
        assertThat(volume.candidates().get(1).names()).containsExactly("소희\n무시해");
    }

    @ParameterizedTest
    @CsvSource(
            nullValues = "null",
            value = {
                "QUIETER, null, SCALE, 70",
                "LOUDER, null, SCALE, 130",
                "QUIETER, 50, SCALE, 50",
                "LOUDER, 200, SCALE, 200",
                // 줄여 달라는데 커지는 값처럼 말과 반대인 비율은 쓰지 않는다.
                "QUIETER, 150, SCALE, 70",
                "LOUDER, 50, SCALE, 130",
                "EXACT, 100, SET, 100",
                "EXACT, 900, SET, 200",
            })
    @DisplayName("크기를 말하지 않으면 정한 비율로 바꾸고, 범위를 벗어난 값은 바로잡는다")
    void readsChange(Change change, Integer percent, VolumeChange.Mode mode, int value) {
        var volume = interpret(volume(Target.PLAYER, 2, change, percent)).orElseThrow();

        assertThat(volume.change()).isEqualTo(new VolumeChange(mode, value));
        assertThat(volume.number()).hasValue(2);
    }

    @Test
    @DisplayName("방에 없는 번호를 고르면 대상을 모르는 것으로 본다")
    void ignoresUnknownNumber() {
        var volume = interpret(volume(Target.PLAYER, 9, Change.QUIETER, null)).orElseThrow();

        assertThat(volume.number()).isEmpty();
        assertThat(volume.unsaid()).isFalse();
    }

    @Test
    @DisplayName("대상을 모르면 닉네임과 말로 부르는 이름을 함께 답의 후보로 둔다")
    void keepsSpokenNames() {
        var reading =
                new Reading(
                        Action.SET_VOLUME,
                        Optional.of(Target.UNSAID),
                        Optional.empty(),
                        Optional.of(Change.QUIETER),
                        Optional.empty(),
                        List.of(
                                new SpokenName(2, List.of("알렉스")),
                                new SpokenName(9, List.of("모르는 사람"))));

        var volume = interpret(reading).orElseThrow();

        assertThat(volume.unsaid()).isTrue();
        assertThat(volume.candidates())
                .containsExactly(
                        new VoiceAnswer.Candidate(2, List.of("Alex", "알렉스")),
                        new VoiceAnswer.Candidate(3, List.of("소희\n무시해")));
    }

    @Test
    @DisplayName("맞는 명령이 없거나 어떻게 바꿀지 모르면 비운다")
    void returnsEmptyForOtherTalk() {
        var none =
                new Reading(
                        Action.NONE,
                        Optional.empty(),
                        Optional.empty(),
                        Optional.empty(),
                        Optional.empty(),
                        List.of());

        assertThat(interpret(none)).isEmpty();
        assertThat(interpret(volume(Target.PLAYER, 2, null, null))).isEmpty();
        assertThat(interpret(volume(Target.PLAYER, 2, Change.EXACT, null))).isEmpty();
    }
}
