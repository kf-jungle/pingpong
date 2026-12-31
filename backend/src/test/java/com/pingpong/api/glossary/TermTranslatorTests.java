package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class TermTranslatorTests {

    private final TextAi ai = mock();

    private String translate(String answer) {
        when(ai.ask(any(), anyString(), anyMap()))
                .thenReturn(new TermTranslator.Expression(answer));
        return new TermTranslator(ai).translate("확킬", Lang.KO, "기절한 적을 마무리", Lang.EN, "pubg");
    }

    @Test
    @DisplayName("용어와 뜻을 자료로 보내고 모델이 만든 표현을 돌려준다")
    void returnsExpression() {
        assertThat(translate(" finish the knock ")).isEqualTo("finish the knock");

        verify(ai)
                .ask(
                        eq(TermTranslator.Expression.class),
                        argThat(it -> it.contains("Korean") && it.contains("English")),
                        eq(Map.of("game", "pubg", "term", "확킬", "meaning", "기절한 적을 마무리")));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {" ", "one\ntwo"})
    @DisplayName("비었거나 한 줄이 아닌 표현은 쓰지 않는다")
    void rejectsUnusableExpression(String answer) {
        assertAiFailed(answer);
    }

    @Test
    @DisplayName("저장할 수 없을 만큼 긴 표현은 쓰지 않는다")
    void rejectsLongExpression() {
        assertAiFailed("a".repeat(101));
    }

    private void assertAiFailed(String answer) {
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> translate(answer))
                .satisfies(ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.AI_FAILED));
    }
}
