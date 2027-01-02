package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.entry;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.pingpong.api.common.Lang;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ChatTermsTests {

    private final GlossarySets sets = mock(GlossarySets.class);
    private final DefaultTerms defaults = mock(DefaultTerms.class);
    private final ChatTerms terms = new ChatTerms(sets, defaults);

    @ParameterizedTest(name = "{2} 에 {0}: {3}")
    @CsvSource({
        "뚝배기 깨자, ko, 뚝배기깨자 ㄱㄱ, true",
        "피, ko, 피가 없어, true",
        "피, ko, 피해 가자, false",
        "M24, ko, M249 주웠다, false",
        "M24, ko, m24로 쏴, true",
        "3배, ko, 13배 있어, false",
        "98K, ko, Kar98K 줘, true",
        "push, en, pushing now, false",
        "push, en, Push now, true",
        // 영어를 섞어 쓰는 한국어 글에서도 찾는다.
        "push, en, push하자, true",
        "空投, zh, 去捡空投吧, true"
    })
    @DisplayName("통역과 같은 기준으로 글에 나온 용어를 찾는다")
    void findsWord(String word, String lang, String text, boolean expected) {
        assertThat(ChatTerms.appears(word, lang, text)).isEqualTo(expected);
    }

    @Test
    @DisplayName("같은 말이면 서버 용어가 기본 용어를 이기고, 읽는 사람의 언어로 쓰는 말이 없는 용어는 뺀다")
    void prefersServerTerms() {
        when(sets.findServerTerms("s_1", "pubg"))
                .thenReturn(
                        List.of(
                                new TermEntry(
                                        "pubg",
                                        "보급",
                                        "ko",
                                        null,
                                        Map.of("en", "care\npackage"),
                                        null),
                                new TermEntry(null, "존버", "ko", null, Map.of("ja", "待ち"), null)));
        when(defaults.find("pubg", null))
                .thenReturn(
                        List.of(
                                new SnapshotTerm(
                                        "d_1", "GAME", "보급", "ko", Map.of("en", "airdrop")),
                                // 번역 쪽 말이 글에 나와도 찾는다.
                                new SnapshotTerm(
                                        "d_2", "GAME", "circle", "en", Map.of("ko", "자기장"))));

        assertThat(terms.find("s_1", "pubg", List.of("보급 먹고 존버", "자기장 온다"), Lang.EN))
                .containsExactly(entry("보급", "care package"), entry("자기장", "circle"));
    }

    @Test
    @DisplayName("서버도 게임도 없는 대화에서는 찾지 않는다")
    void findsNothingInDirectMessage() {
        assertThat(terms.find(null, null, List.of("보급"), Lang.EN)).isEmpty();
    }
}
