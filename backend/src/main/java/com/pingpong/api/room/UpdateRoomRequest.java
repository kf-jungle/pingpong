package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record UpdateRoomRequest(
        @Schema(description = "공개 범위. `public`, `private`") @Nullable Visibility visibility,
        @Nullable @Schema(description = "음성방 모집 제목. 빈 문자열이면 모집 마감") String recruitmentTitle,
        @Nullable String recruitmentGame) {
    // 생략은 허용하되 null이나 숫자 인덱스가 의도하지 않은 공개 전환으로 이어지지 않게 한다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateRoomRequest parse(JsonNode input) {
        if (!input.isObject()) throw new IllegalArgumentException("방 설정 요청 형식 오류");
        var value = input.get("visibility");
        var title = input.get("recruitment_title");
        var game = input.get("recruitment_game");
        if (game != null && (!game.isString() || title == null))
            throw new IllegalArgumentException("모집 게임 형식 오류");
        if (title != null) {
            if (value != null || !title.isString())
                throw new IllegalArgumentException("모집 글 요청 형식 오류");
            return new UpdateRoomRequest(
                    null, title.asString(), game == null ? null : game.asString());
        }
        if (value == null) return new UpdateRoomRequest(null, null, null);
        if (!value.isString()) throw new IllegalArgumentException("잘못된 공개 범위");
        return new UpdateRoomRequest(
                switch (value.asString()) {
                    case "public" -> Visibility.PUBLIC;
                    case "private" -> Visibility.PRIVATE;
                    default -> throw new IllegalArgumentException("잘못된 공개 범위");
                },
                null,
                null);
    }
}
