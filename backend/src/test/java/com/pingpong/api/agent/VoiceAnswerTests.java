package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.agent.VoiceAnswer.Candidate;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class VoiceAnswerTests {

    private static final List<Candidate> PLAYERS =
            List.of(
                    new Candidate(2, List.of("Alex", "알렉스")),
                    new Candidate(3, List.of("소희")),
                    new Candidate(12, List.of("Player One", "플레이어 원")));

    private static VoiceAnswer read(String text) {
        return VoiceAnswer.read(text, PLAYERS);
    }

    @ParameterizedTest
    @CsvSource({
        "2번., 2",
        "이번이요, 2",
        "삼 번, 3",
        "3, 3",
        "12번, 12",
        "Number two., 2",
        "player 3, 3",
        "2番です, 2",
        "三番, 3",
        "二号。, 2",
        "알렉스!, 2",
        "ALEX, 2",
        "알렉스요, 2",
        "소희야, 3",
        "소희 님 목소리요, 3",
        "플레이어 원, 12",
    })
    @DisplayName("번호나 이름만 말하면 그 사람을 고른 답이다")
    void picksPlayer(String text, int number) {
        assertThat(read(text)).isEqualTo(new VoiceAnswer.Picked(List.of(number)));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "3번 뒤에 적!",
                "소희야 뒤에 적!",
                "뒤에 적!",
                "알렉스 살려 줘",
                "두 명 남았어",
                "1, 2!",
                "3:0",
                "오",
                "이",
                "one more",
                "취소하지 말고 들어가",
                "...",
                ""
            })
    @DisplayName("다른 말이 섞였거나 감탄사면 답이 아니다")
    void leavesTalkAlone(String text) {
        assertThat(read(text)).isInstanceOf(VoiceAnswer.NotAnswer.class);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "취소",
                "취소해 줘.",
                "아니야",
                "됐어",
                "Cancel.",
                "never mind",
                "キャンセル",
                "やめて",
                "取消",
                "算了"
            })
    @DisplayName("취소나 거절만 말하면 명령을 끝낸다")
    void cancels(String text) {
        assertThat(read(text)).isInstanceOf(VoiceAnswer.Cancelled.class);
    }

    @Test
    @DisplayName("이름이 같은 사람은 모두 고르고, 없는 번호는 아무도 고르지 않는다")
    void reportsHowManyMatched() {
        var twins =
                List.of(
                        new Candidate(2, List.of("알렉스")),
                        new Candidate(3, List.of("Alex", "알렉스")),
                        // 기호뿐인 닉네임은 말로 부를 수 없어 번호로만 고른다.
                        new Candidate(4, List.of("★")));

        assertThat(VoiceAnswer.read("알렉스", twins)).isEqualTo(new VoiceAnswer.Picked(List.of(2, 3)));
        assertThat(VoiceAnswer.read("7번", twins)).isEqualTo(new VoiceAnswer.Picked(List.of()));
        assertThat(VoiceAnswer.read("★", twins)).isInstanceOf(VoiceAnswer.NotAnswer.class);
    }

    @Test
    @DisplayName("닉네임이 취소인 사람이 있어도 취소하면 아무도 고르지 않는다")
    void prefersCancelOverName() {
        var players = List.of(new Candidate(2, List.of("취소")));

        assertThat(VoiceAnswer.read("취소", players)).isInstanceOf(VoiceAnswer.Cancelled.class);
        assertThat(VoiceAnswer.read("2번", players)).isEqualTo(new VoiceAnswer.Picked(List.of(2)));
    }
}
