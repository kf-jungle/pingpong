package com.pingpong.api.translation;

import com.pingpong.api.translation.MessageTranslationRepository.Line;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Stream;

/**
 * 한 사람이 쪼개 보낸 글을 묶고, 번역할 때 참고할 앞뒤 글을 고른다.
 *
 * <p>몇 개까지 보낼지는 모두 여기서 정한다. 번역 품질을 비교할 때 이 숫자만 바꾼다.
 */
final class ChatFlow {

    /** 참고할 앞뒤 글의 수. 이어 쓴 글은 묶음 하나로 센다. */
    static final int UNITS_BEFORE = 5;

    static final int UNITS_AFTER = 2;

    /** 이보다 오래 떨어진 글은 다른 이야기일 때가 많다. */
    static final Duration CONTEXT_REACH = Duration.ofMinutes(10);

    static final int BURST_SIZE = 5;
    static final Duration BURST_GAP = Duration.ofMinutes(1);

    /** 쪼개 보낸 글은 짧다. 긴 글까지 묶으면 AI 의 답이 길이 제한에 걸려 모두 실패한다. */
    static final int BURST_LENGTH = 1_000;

    /** 앞뒤 글 하나에서 참고로 보낼 글자 수. 긴 글 하나가 비용과 시간을 늘리지 않게 한다. */
    static final int CONTEXT_LENGTH = 200;

    /** 번역할 글마다 DB 에서 읽을 앞뒤 글의 수. 자기 묶음의 나머지까지 들어간다. */
    static final int LINES_BEFORE = (UNITS_BEFORE + 1) * BURST_SIZE;

    static final int LINES_AFTER = (UNITS_AFTER + 1) * BURST_SIZE;

    /** 번역하지 않고 참고로만 보내는 글 */
    record Context(List<Line> before, List<Line> after) {}

    private ChatFlow() {}

    /**
     * 번역할 글을 AI 에 함께 보낼 묶음으로 나눈다.
     *
     * @param lines 채널에 올라온 순서
     */
    static List<List<Line>> bursts(List<Line> lines, Set<String> targets) {
        return units(lines).stream()
                .map(unit -> unit.stream().filter(it -> targets.contains(it.messageId())).toList())
                .filter(Predicate.not(List::isEmpty))
                .toList();
    }

    /**
     * 번역할 글의 앞뒤에서 참고할 글을 고른다. 같은 묶음에 있지만 이번에 번역하지 않는 글도 들어간다.
     *
     * @param burst {@link #bursts} 가 준 묶음이나 그 일부
     */
    static Context context(List<Line> lines, List<Line> burst) {
        var units = units(lines);
        var holding =
                units.stream().filter(unit -> unit.stream().anyMatch(burst::contains)).toList();
        int first = units.indexOf(holding.getFirst());
        int last = units.indexOf(holding.getLast());
        var start = burst.getFirst();
        var end = burst.getLast();
        var near =
                units
                        .subList(
                                Math.max(0, first - UNITS_BEFORE),
                                Math.min(units.size(), last + UNITS_AFTER + 1))
                        .stream()
                        .flatMap(List::stream)
                        .filter(it -> !burst.contains(it))
                        .filter(it ->
                                !it.postedAt().isBefore(start.postedAt().minus(CONTEXT_REACH))
                                        && !it.postedAt()
                                                .isAfter(end.postedAt().plus(CONTEXT_REACH)))
                        .toList();
        return new Context(
                near.stream().filter(it -> it.seq() < end.seq()).toList(),
                near.stream().filter(it -> it.seq() > end.seq()).toList());
    }

    /** 보낼 수 없는 글은 빼지만, 사이에 끼어 있으면 앞뒤를 한 묶음으로 잇지 않는다. */
    private static List<List<Line>> units(List<Line> lines) {
        var units = new ArrayList<List<Line>>();
        Line previous = null;
        for (var line : lines) {
            if (line.sendable()) {
                if (previous == null || !continues(units.getLast(), previous, line)) {
                    units.add(new ArrayList<>());
                }
                units.getLast().add(line);
            }
            previous = line.sendable() ? line : null;
        }
        return units;
    }

    private static boolean continues(List<Line> unit, Line previous, Line line) {
        int length =
                Stream.concat(unit.stream(), Stream.of(line))
                        .mapToInt(it -> it.text().length())
                        .sum();
        return previous.authorId().equals(line.authorId())
                && Duration.between(previous.postedAt(), line.postedAt()).compareTo(BURST_GAP) <= 0
                && unit.size() < BURST_SIZE
                && length <= BURST_LENGTH;
    }
}
