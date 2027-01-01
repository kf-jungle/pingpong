package com.pingpong.api.translation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class UtteranceCheckerTests {

    private static final Instant EXPIRES_AT = Instant.parse("2026-12-24T03:30:00.950Z");
    private static final Utterance UTTERANCE =
            new Utterance(
                    "u_9",
                    "p_1",
                    Lang.KO,
                    "쟤 개피야",
                    EXPIRES_AT,
                    Map.of(Lang.EN, "He is dog blood", Lang.ZH, "他是狗血"),
                    Map.of("p_2", Lang.EN, "p_3", Lang.ZH),
                    Map.of());

    private final TextAi ai = mock(TextAi.class);
    private final UtteranceChecker checker = new UtteranceChecker(ai);

    private void answer(String backTranslation, UtteranceChecker.Candidate... terms) {
        when(ai.ask(eq(UtteranceChecker.Answer.class), any(), any()))
                .thenReturn(new UtteranceChecker.Answer(backTranslation, List.of(terms)));
    }

    @Test
    @DisplayName("고른 언어의 번역문만 보내고, 원문에 있는 표현과 겹치지 않는 뜻만 남긴다")
    void keepsOnlyUsableTerms() {
        answer(
                " 쟤는 개의 피야 ",
                new UtteranceChecker.Candidate(
                        "개피", List.of("체력이 거의 없음", " 체력이 거의 없음", "", "개의 피")),
                new UtteranceChecker.Candidate("기절", List.of("쓰러짐")),
                new UtteranceChecker.Candidate("쟤", List.of(" ")));

        assertThat(checker.check(UTTERANCE, Lang.ZH, "pubg"))
                .isEqualTo(
                        new UtteranceCheck(
                                "u_9",
                                Lang.ZH,
                                Lang.KO,
                                "쟤 개피야",
                                "쟤는 개의 피야",
                                EXPIRES_AT,
                                List.of(
                                        new UtteranceCheck.Term(
                                                "개피", List.of("체력이 거의 없음", "개의 피")))));
        verify(ai)
                .ask(
                        eq(UtteranceChecker.Answer.class),
                        any(),
                        eq(Map.of("game", "pubg", "original", "쟤 개피야", "translation", "他是狗血")));
    }

    @Test
    @DisplayName("역번역이 비어 있으면 실패로 알린다")
    void rejectsBlankBackTranslation() {
        answer(" ");

        assertThatThrownBy(() -> checker.check(UTTERANCE, Lang.EN, "pubg"))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.AI_FAILED));
    }
}
