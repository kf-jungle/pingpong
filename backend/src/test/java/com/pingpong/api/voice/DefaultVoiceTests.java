package com.pingpong.api.voice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class DefaultVoiceTests {

    @ParameterizedTest
    @CsvSource({
        "1, default_01",
        "2, default_02",
        "3, default_03",
        "4, default_04",
        "5, default_01",
        "6, default_02"
    })
    @DisplayName("참여자 번호에 따라 구별되는 기본 목소리 ID를 배정하고 4인 이후는 순환한다")
    void assignsDefaultVoiceByParticipantNumber(int number, String expectedVoiceId) {
        assertThat(DefaultVoice.forParticipantNumber(number)).isEqualTo(expectedVoiceId);
    }

    @Test
    @DisplayName("참여자 번호가 1 미만이면 예외를 던진다")
    void rejectsNonPositiveParticipantNumber() {
        assertThatThrownBy(() -> DefaultVoice.forParticipantNumber(0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> DefaultVoice.forParticipantNumber(-1))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
