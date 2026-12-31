package com.pingpong.api.game;

import java.util.List;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/** 방을 만들 수 있는 게임과 맵. 기본 용어는 DB 의 {@code game_pack_links} 가 같은 키로 잇는다. */
public final class Games {

    static final List<GameResponse> ALL =
            List.of(
                    new GameResponse(
                            "pubg", "배틀그라운드", List.of(new GameMapResponse("erangel", "에란겔"))),
                    new GameResponse("valorant", "발로란트", List.of()),
                    new GameResponse("overwatch2", "오버워치 2", List.of()),
                    new GameResponse("lol", "리그 오브 레전드", List.of()),
                    new GameResponse("lostark", "로스트아크", List.of()),
                    new GameResponse("minecraft", "마인크래프트", List.of()));

    private Games() {}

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

    /** AI 지시문에 넣을 게임과 맵의 키와 이름. 한 줄에 게임 하나씩이다. */
    public static String promptList() {
        return ALL.stream()
                .map(it ->
                        "- %s (%s), maps: %s"
                                .formatted(
                                        it.game(),
                                        it.name(),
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
