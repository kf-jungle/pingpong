package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 채팅 글에 나온 용어를 서버 용어집과 게임 기본 용어에서 찾는다. 서버에서 정한 말이 먼저다. */
@Component
public class ChatTerms {

    /** 용어가 많이 나온 긴 글에서도 AI 에 보내는 양을 정해 둔다. */
    private static final int MAX_TERMS = 30;

    /** 한 글자 용어("피")는 "피해" 같은 말에도 들어 있어서 조사만 붙을 수 있게 한다. */
    private static final String PARTICLES = "(?:이|가|은|는|을|를|에|에서|로|도|만|랑)?";

    private final GlossarySets sets;
    private final DefaultTerms defaults;

    ChatTerms(GlossarySets sets, DefaultTerms defaults) {
        this.sets = sets;
        this.defaults = defaults;
    }

    /**
     * 글에 그대로 나온 용어와 {@code to} 언어로 쓰는 말. 글을 어느 언어로 썼는지 모르므로 나머지 언어의 말을 모두 찾는다.
     *
     * @param serverId DM 이면 null
     * @param game 서버의 대표 게임. 고르지 않았으면 null
     */
    public Map<String, String> find(
            @Nullable String serverId, @Nullable String game, Collection<String> texts, Lang to) {
        var words =
                Stream.concat(
                        serverId == null
                                ? Stream.of()
                                : sets.findServerTerms(serverId, game).stream()
                                        .map(it ->
                                                words(
                                                        it.sourceLang(),
                                                        it.sourceText(),
                                                        it.translations())),
                        game == null
                                ? Stream.of()
                                : defaults.find(game, null).stream()
                                        .map(it ->
                                                words(
                                                        it.sourceLang(),
                                                        it.sourceText(),
                                                        it.translations())));
        var text = String.join("\n", texts);
        var found = new LinkedHashMap<String, String>();
        var target = code(to);
        words.filter(it -> it.containsKey(target))
                .forEach(it ->
                        it.forEach((lang, word) -> {
                            if (!lang.equals(target) && appears(word, lang, text)) {
                                found.putIfAbsent(oneLine(word), oneLine(it.get(target)));
                            }
                        }));
        return found.entrySet().stream()
                .limit(MAX_TERMS)
                .collect(
                        Collectors.toMap(
                                Map.Entry::getKey,
                                Map.Entry::getValue,
                                (first, second) -> first,
                                LinkedHashMap::new));
    }

    private static Map<String, String> words(
            String sourceLang, String sourceText, Map<String, String> translations) {
        var words = new HashMap<>(translations);
        words.put(sourceLang, sourceText);
        return words;
    }

    /** 통역 워커의 {@code stages/glossary.py} 와 같은 기준으로 찾는다. 띄어쓰기와 대소문자는 달라도 된다. */
    static boolean appears(String word, String lang, String text) {
        var letters = word.replaceAll("\\s+", "");
        if (letters.isEmpty()) return false;
        var body =
                letters.codePoints()
                        .mapToObj(it -> Pattern.quote(Character.toString(it)))
                        .collect(Collectors.joining("\\s*"));
        // 숫자나 영어 한 덩어리를 중간에서 자르지 않는다. "M249"는 "M24"가, "13배"는 "3배"가 아니다.
        var before = runOf(letters.charAt(0));
        var after = runOf(letters.charAt(letters.length() - 1));
        var pattern =
                lang.equals(code(Lang.KO)) && letters.length() == 1
                        ? "(?<![\\p{L}\\p{N}_])" + body + "(?=" + PARTICLES + "(?![\\p{L}\\p{N}_]))"
                        : lang.equals(code(Lang.EN))
                                ? "(?<!\\w)" + body + "(?!\\w)"
                                : (before == null ? "" : "(?<!" + before + ")")
                                        + body
                                        + (after == null ? "" : "(?!" + after + ")");
        return Pattern.compile(pattern, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                .matcher(text)
                .find();
    }

    /** 이 글자와 이어지면 한 덩어리로 읽히는 글자들 */
    private static @Nullable String runOf(char letter) {
        if (letter >= '0' && letter <= '9') return "[0-9]";
        return letter < 128 && Character.isLetter(letter) ? "[A-Za-z]" : null;
    }

    /** 서버 용어는 사용자가 적는다. 줄을 바꿔 다른 용어나 지시문처럼 보이지 않게 한다. */
    private static String oneLine(String word) {
        return word.strip().replaceAll("\\s+", " ");
    }

    private static String code(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }
}
