package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record UpdateRoomRequest(
        @Nullable @Schema(description = "공개 범위. `public`, `private`") Visibility visibility,
        @Nullable @Schema(description = "게임 키. 게임을 바꾸면서 `map`을 생략하면 맵은 비운다", example = "pubg")
                String game,
        @Nullable @Schema(description = "맵 키. `null`이면 맵을 고르지 않은 것으로 바꾼다", example = "erangel")
                String map,
        // 맵을 비우라는 null과 보내지 않은 것을 구분한다.
        @Schema(hidden = true) boolean hasMap,
        @Nullable @Schema(description = "음성방 모집 제목. 빈 문자열이면 모집 마감") String recruitmentTitle,
        @Nullable @Schema(description = "모집할 게임 키. 통화에서 쓰는 게임은 바꾸지 않는다") String recruitmentGame) {
    // 생략은 허용하되 null이나 숫자 인덱스가 의도하지 않은 공개 전환으로 이어지지 않게 한다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateRoomRequest parse(JsonNode input) {
        if (!input.isObject()) throw new IllegalArgumentException("방 설정 요청 형식 오류");
        var visibility = text(input, "visibility");
        var map = input.get("map");
        boolean clearsMap = map != null && map.isNull();
        var title = text(input, "recruitment_title");
        var recruitmentGame = text(input, "recruitment_game");
        if (title == null && recruitmentGame != null)
            throw new IllegalArgumentException("모집 게임 형식 오류");
        // 모집은 따로 저장한다. 함께 받으면 방 설정이 조용히 무시된다.
        if (title != null && (visibility != null || input.has("game") || map != null))
            throw new IllegalArgumentException("모집 글 요청 형식 오류");
        return new UpdateRoomRequest(
                switch (visibility) {
                    case null -> null;
                    case "public" -> Visibility.PUBLIC;
                    case "private" -> Visibility.PRIVATE;
                    default -> throw new IllegalArgumentException("잘못된 공개 범위");
                },
                text(input, "game"),
                clearsMap ? null : text(input, "map"),
                map != null,
                title,
                recruitmentGame);
    }

    private static @Nullable String text(JsonNode input, String field) {
        var value = input.get(field);
        if (value == null) return null;
        if (!value.isString()) throw new IllegalArgumentException("잘못된 " + field);
        return value.asString();
    }
}
