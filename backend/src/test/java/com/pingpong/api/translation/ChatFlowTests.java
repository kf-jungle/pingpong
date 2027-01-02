package com.pingpong.api.translation;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.common.Lang;
import com.pingpong.api.translation.MessageTranslationRepository.Line;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ChatFlowTests {

    private static final Instant START = Instant.parse("2027-01-03T00:00:00Z");

    private final List<Line> lines = new ArrayList<>();

    /** 글자가 곧 메시지 ID 다. */
    private Line say(String author, String text, int second) {
        return add(author, text, second, true);
    }

    private Line add(String author, String text, int second, boolean sendable) {
        var line =
                new Line(
                        text,
                        lines.size() + 1,
                        author,
                        text,
                        Lang.KO,
                        START.plusSeconds(second),
                        sendable,
                        false);
        lines.add(line);
        return line;
    }

    private List<String> bursts(String... targets) {
        return ChatFlow.bursts(lines, Set.of(targets)).stream().map(ChatFlowTests::ids).toList();
    }

    private static String ids(List<Line> lines) {
        return lines.stream().map(Line::messageId).collect(Collectors.joining(" "));
    }

    @Test
    @DisplayName("한 사람이 1분 안에 이어 쓴 글만 묶고, 다른 사람이 끼거나 1분을 넘기면 나눈다")
    void groupsSplitMessages() {
        say("haru", "a", 0);
        say("haru", "b", 60);
        say("haru", "c", 121);
        say("noah", "d", 122);
        say("haru", "e", 123);

        assertThat(bursts("a", "b", "c", "d", "e")).containsExactly("a b", "c", "d", "e");
        assertThat(bursts("b", "e")).containsExactly("b", "e");
    }

    @Test
    @DisplayName("보낼 수 없는 글은 빼고, 그 글이 사이에 끼었으면 앞뒤를 잇지 않는다")
    void breaksAtUnsendableLine() {
        say("haru", "a", 0);
        add("noah", "x", 1, false);
        say("haru", "b", 2);

        assertThat(bursts("a", "x", "b")).containsExactly("a", "b");
    }

    @Test
    @DisplayName("한 묶음은 다섯 글까지이고, 합쳐서 1,000자를 넘으면 그 앞에서 나눈다")
    void limitsBurst() {
        for (int i = 1; i <= 6; i++) say("haru", "m" + i, i);
        assertThat(bursts("m1", "m2", "m3", "m4", "m5", "m6"))
                .containsExactly("m1 m2 m3 m4 m5", "m6");

        var longText = "가".repeat(600);
        var otherText = "나".repeat(600);
        say("noah", longText, 10);
        say("noah", otherText, 11);
        assertThat(bursts(longText, otherText)).containsExactly(longText, otherText);
    }

    @Test
    @DisplayName("이어 쓴 글을 하나로 세어 앞 다섯 묶음과 뒤 두 묶음만 참고한다")
    void countsBurstAsOneUnit() {
        for (int i = 1; i <= 6; i++) {
            say("u" + i, "p" + i, i);
            say("u" + i, "q" + i, i);
        }
        var target = say("haru", "target", 10);
        for (int i = 1; i <= 3; i++) say("u" + i, "n" + i, 10 + i);

        var context = ChatFlow.context(lines, List.of(target));

        assertThat(ids(context.before())).isEqualTo("p2 q2 p3 q3 p4 q4 p5 q5 p6 q6");
        assertThat(ids(context.after())).isEqualTo("n1 n2");
    }

    @Test
    @DisplayName("앞서 번역한 글에 한 줄을 더 쓰면 그 줄만 번역하고, 앞의 줄들은 참고로 보낸다")
    void usesEarlierLinesOfBurst() {
        say("noah", "before", 0);
        say("haru", "a", 1);
        say("haru", "b", 2);
        var added = say("haru", "c", 3);

        assertThat(bursts("c")).containsExactly("c");
        var context = ChatFlow.context(lines, List.of(added));
        assertThat(ids(context.before())).isEqualTo("before a b");
        assertThat(context.after()).isEmpty();
    }

    @Test
    @DisplayName("10분 넘게 떨어진 글과 보낼 수 없는 글은 참고로도 보내지 않는다")
    void skipsFarOrUnsendableLines() {
        say("noah", "old", 0);
        say("noah", "near", 1);
        add("sora", "secret", 2, false);
        var target = say("haru", "target", 601);
        add("sora", "hidden", 602, false);
        say("noah", "soon", 1201);
        say("noah", "late", 1202);

        var context = ChatFlow.context(lines, List.of(target));

        assertThat(ids(context.before())).isEqualTo("near");
        assertThat(ids(context.after())).isEqualTo("soon");
    }

    @Test
    @DisplayName("DB에서 읽는 앞뒤 글의 수는 가장 긴 묶음들이 이어져도 모자라지 않는다")
    void readsEnoughLines() {
        var ids = IntStream.range(0, 60).mapToObj(i -> "u" + i / 5 + "-" + i).toList();
        ids.forEach(id -> say(id.split("-")[0], id, 0));
        // 여덟째 묶음의 마지막 글과 첫 글이 앞뒤로 가장 멀리 본다.
        for (int at : new int[] {39, 35}) {
            var loaded =
                    lines.subList(at + 1 - ChatFlow.LINES_BEFORE, at + 1 + ChatFlow.LINES_AFTER);

            assertThat(ChatFlow.context(loaded, List.of(lines.get(at))))
                    .isEqualTo(ChatFlow.context(lines, List.of(lines.get(at))));
        }
    }
}
