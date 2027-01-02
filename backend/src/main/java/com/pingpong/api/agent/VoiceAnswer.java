package com.pingpong.api.agent;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.regex.Pattern;

/**
 * "누구 소리를 줄일까요?"나 "눕혔다를 기절로 통역할까요?"에 대한 답인지 AI 없이 가려낸다.
 *
 * <p>질문을 듣는 동안에도 팀에 하는 말이 이어진다. 말 전체가 번호, 이름, 승낙, 취소일 때만 답으로 본다. "3번 뒤에 적!"까지 답으로 보면 급한 말이 통역에서
 * 사라진다.
 */
sealed interface VoiceAnswer {

    /** 고른 참여자의 번호. 이름이 같으면 여럿이고, 없는 번호를 말했으면 비어 있다. */
    record Picked(List<Integer> numbers) implements VoiceAnswer {}

    record Cancelled() implements VoiceAnswer {}

    record NotAnswer() implements VoiceAnswer {}

    /**
     * @param names 닉네임과, 말로 부르면 글자로 적히는 이름. 닉네임이 "Alex" 면 "알렉스"라고 적힌다.
     */
    record Candidate(int number, List<String> names) {}

    Map<String, Integer> NUMBER_WORDS =
            Map.ofEntries(
                    Map.entry("일", 1),
                    Map.entry("이", 2),
                    Map.entry("삼", 3),
                    Map.entry("사", 4),
                    Map.entry("오", 5),
                    Map.entry("육", 6),
                    Map.entry("칠", 7),
                    Map.entry("팔", 8),
                    Map.entry("구", 9),
                    Map.entry("십", 10),
                    Map.entry("one", 1),
                    Map.entry("two", 2),
                    Map.entry("three", 3),
                    Map.entry("four", 4),
                    Map.entry("five", 5),
                    Map.entry("six", 6),
                    Map.entry("seven", 7),
                    Map.entry("eight", 8),
                    Map.entry("nine", 9),
                    Map.entry("ten", 10),
                    Map.entry("一", 1),
                    Map.entry("二", 2),
                    Map.entry("两", 2),
                    Map.entry("三", 3),
                    Map.entry("四", 4),
                    Map.entry("五", 5),
                    Map.entry("六", 6),
                    Map.entry("七", 7),
                    Map.entry("八", 8),
                    Map.entry("九", 9),
                    Map.entry("十", 10));

    /** 답 뒤에 붙는 말. "소희 님 목소리요"도 이름만 말한 것으로 본다. */
    String ENDING = "(?:님|씨|이)?(?:목소리|소리|거|꺼)?(?:요|이요|야|이야|예요|이에요|さん|です|さんです)?";

    /** "오"나 "이"는 감탄사일 수 있다. 숫자를 말로 적었으면 번호라는 말이 함께 있어야 한다. */
    Pattern NUMBER =
            Pattern.compile(
                    "(?:(?:number|player|no)?([0-9]{1,4})(?:번|番|号|號)?"
                            + "|(?:number|player)(one|two|three|four|five|six|seven|eight|nine|ten)"
                            + "|([일이삼사오육칠팔구십一二两三四五六七八九十])(?:번|番|号|號))"
                            + ENDING);

    Pattern CANCEL =
            Pattern.compile(
                    "취소(?:해|해줘|할게|할래)?요?|아니(?:야|요|에요)?|됐어요?|그만(?:해|둬)?요?"
                            + "|cancel(?:it|that)?|nevermind|no|stop"
                            + "|キャンセル(?:して)?|取り消し(?:て)?|いいえ|やめて"
                            + "|取消|算了|不用了?|不是");

    /** 급할 때 내는 "어!"나 방향을 말하는 "right"는 넣지 않는다. */
    Pattern YES =
            Pattern.compile(
                    "응+|네+|넵|예|그래요?|맞아요?|좋아요?|오케이|해(?:줘|주세요)?요?"
                            + "|yes|yeah|yep|yup|sure|ok|okay|doit|goahead|yesplease"
                            + "|はい|うん|ええ|お願い(?:します)?|オッケー|オーケー|いいよ|いいです"
                            + "|是的?|对|好的?|可以|行|嗯");

    /** "내보내 줘"처럼 물은 일을 그대로 시키는 말. 다른 일을 시키는 말이 승낙이 되지 않게 명령마다 따로 둔다. */
    Map<String, Pattern> SAME_REQUEST =
            Map.of(
                    "upsert_room_glossary", request("바꿔|저장해|통역해"),
                    "create_room", request("만들어"),
                    "invite_friend", request("초대해"),
                    "remove_participant", request("내보내"),
                    "change_game", request("바꿔"));

    private static Pattern request(String verbs) {
        return Pattern.compile("(?:" + verbs + ")(?:줘|주세요)?요?");
    }

    /** 취소한다는 말이 아니어도 하지 말라는 뜻이다. */
    Pattern NO = Pattern.compile("아니아니|아뇨|싫어요?|(?:바꾸지|내보내지|만들지|하지)마요?|nope|dont|だめ|いや|不要|不行|不|别");

    /** "1, 2!"나 "3:0"은 한 사람의 번호가 아니다. 부호를 지우면 12번이나 30번이 된다. */
    Pattern SPLIT_NUMBERS = Pattern.compile("[0-9][^\\p{L}0-9]+[0-9]");

    static VoiceAnswer read(String text, List<Candidate> candidates) {
        var said = simplify(text);
        if (said.isEmpty()
                || SPLIT_NUMBERS.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC)).find()) {
            return new NotAnswer();
        }
        // 닉네임이 "취소"인 사람이 있어도 그만두겠다는 말이 먼저다. 그 사람은 번호로 고른다.
        if (CANCEL.matcher(said).matches()) return new Cancelled();
        var number = number(said);
        var matched =
                candidates.stream()
                        .filter(it ->
                                (number.isPresent() && number.getAsInt() == it.number())
                                        || it.names().stream().anyMatch(name -> isName(said, name)))
                        .map(Candidate::number)
                        .toList();
        return matched.isEmpty() && number.isEmpty() ? new NotAnswer() : new Picked(matched);
    }

    /** 이름이 맞는 보기의 번호. "3"이라는 닉네임을 3번째로 읽지 않게 번호로는 찾지 않는다. */
    static List<Integer> named(String text, List<Candidate> candidates) {
        var said = simplify(text);
        return candidates.stream()
                .filter(it -> it.names().stream().anyMatch(name -> isName(said, name)))
                .map(Candidate::number)
                .toList();
    }

    /**
     * 해도 되면 참, 아니면 거짓. 답이 아니면 비어 있다.
     *
     * @param command 해도 되는지 물은 명령
     */
    static Optional<Boolean> readYesNo(String text, String command) {
        var said = simplify(text);
        if (YES.matcher(said).matches() || SAME_REQUEST.get(command).matcher(said).matches()) {
            return Optional.of(true);
        }
        return CANCEL.matcher(said).matches() || NO.matcher(said).matches()
                ? Optional.of(false)
                : Optional.empty();
    }

    private static OptionalInt number(String said) {
        var matcher = NUMBER.matcher(said);
        if (!matcher.matches()) return OptionalInt.empty();
        if (matcher.group(1) != null) return OptionalInt.of(Integer.parseInt(matcher.group(1)));
        var word = matcher.group(2) != null ? matcher.group(2) : matcher.group(3);
        return OptionalInt.of(NUMBER_WORDS.get(word));
    }

    private static boolean isName(String said, String name) {
        var simple = simplify(name);
        return !simple.isEmpty() && said.matches(Pattern.quote(simple) + ENDING);
    }

    /** 받아쓰기는 띄어쓰기, 부호, 대소문자를 때마다 다르게 적는다. */
    private static String simplify(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{M}\\p{N}ー]", "");
    }
}
