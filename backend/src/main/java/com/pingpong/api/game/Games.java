package com.pingpong.api.game;

import com.pingpong.api.common.Lang;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/** 방을 만들 수 있는 게임과 맵. 기본 용어는 DB 의 {@code game_pack_links} 가 같은 키로 잇는다. */
public final class Games {

    /** 방장이 아직 게임을 고르지 않은 서버 음성방의 값. 고를 수 있는 게임이 아니다. */
    public static final String NOT_CHOSEN = "voice";

    static final List<GameResponse> ALL =
            List.of(
                    new GameResponse(
                            "pubg", "배틀그라운드", List.of(new GameMapResponse("erangel", "에란겔"))),
                    new GameResponse("valorant", "발로란트", List.of()),
                    new GameResponse("overwatch2", "오버워치 2", List.of()),
                    new GameResponse("lol", "리그 오브 레전드", List.of()),
                    new GameResponse("lostark", "로스트아크", List.of()),
                    new GameResponse("minecraft", "마인크래프트", List.of()));

    /** 문장에서 게임을 알아보게 AI 에 알려 주는 별명. 이름만으로는 모델이 자주 틀린다. */
    private static final Map<String, String> NICKNAMES =
            Map.of(
                    "pubg", "배그",
                    "valorant", "발로",
                    "overwatch2", "옵치",
                    "lol", "롤, mode 칼바람 = ARAM",
                    "lostark", "로아",
                    "minecraft", "마크");

    private static final Map<String, String> ENGLISH =
            Map.of(
                    "pubg", "PUBG: Battlegrounds",
                    "valorant", "Valorant",
                    "overwatch2", "Overwatch 2",
                    "lol", "League of Legends",
                    "lostark", "Lost Ark",
                    "minecraft", "Minecraft");

    /**
     * 번호나 이름으로 고를 수 있는 게임.
     *
     * @param names 이 게임을 부르는 이름들
     */
    public record Choice(String game, List<String> names) {}

    private Games() {}

    /** 보여 줄 차례대로 */
    public static List<Choice> choices() {
        return ALL.stream()
                .map(it -> {
                    var english = ENGLISH.get(it.game());
                    return new Choice(
                            it.game(),
                            List.of(
                                    it.name(),
                                    // "오버워치 2"를 "오버워치"라고도 부른다.
                                    it.name().replaceAll(" [0-9]+$", ""),
                                    it.game(),
                                    NICKNAMES.get(it.game()).split(",")[0],
                                    english,
                                    english.replaceAll(" [0-9]+$", ""),
                                    english.replaceAll("^.*: ", "")));
                })
                .toList();
    }

    /** 명령한 언어로 답할 때의 이름. 일본어와 중국어 이용자에게는 영어 이름을 쓴다. */
    public static String name(String game, Lang lang) {
        return lang == Lang.KO ? name(game) : ENGLISH.getOrDefault(game, game);
    }

    /** 맵을 고르지 않았으면 게임만 확인한다. */
    public static boolean supports(String game, @Nullable String map) {
        return ALL.stream()
                .filter(it -> it.game().equals(game))
                .anyMatch(it ->
                        map == null
                                || it.maps().stream().anyMatch(known -> known.map().equals(map)));
    }

    /** 표시 이름. 목록에 없는 게임은 키를 그대로 쓴다. */
    public static String name(String game) {
        return ALL.stream()
                .filter(it -> it.game().equals(game))
                .map(GameResponse::name)
                .findFirst()
                .orElse(game);
    }

    /** AI 지시문에 넣을 게임과 맵의 키, 이름, 별명. 한 줄에 게임 하나씩이다. */
    public static String promptList() {
        return ALL.stream()
                .map(it ->
                        "- %s (%s, %s), maps: %s"
                                .formatted(
                                        it.game(),
                                        it.name(),
                                        NICKNAMES.get(it.game()),
                                        it.maps().isEmpty()
                                                ? "none"
                                                : it.maps().stream()
                                                        .map(map ->
                                                                "%s (%s)"
                                                                        .formatted(
                                                                                map.map(),
                                                                                map.name()))
                                                        .collect(Collectors.joining(", "))))
                .collect(Collectors.joining("\n"));
    }
}
