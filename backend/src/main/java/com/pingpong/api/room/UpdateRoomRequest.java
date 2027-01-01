package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import tools.jackson.databind.JsonNode;

record UpdateRoomRequest(
        @Schema(description = "공개 범위. `public`, `private`") Visibility visibility) {
    // 생략은 허용하되 null이나 숫자 인덱스가 의도하지 않은 공개 전환으로 이어지지 않게 한다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateRoomRequest parse(JsonNode input) {
        if (!input.isObject()) throw new IllegalArgumentException("방 설정 요청 형식 오류");
        var value = input.get("visibility");
        if (value == null) return new UpdateRoomRequest(null);
        if (!value.isString()) throw new IllegalArgumentException("잘못된 공개 범위");
        return new UpdateRoomRequest(
                switch (value.asString()) {
                    case "public" -> Visibility.PUBLIC;
                    case "private" -> Visibility.PRIVATE;
                    default -> throw new IllegalArgumentException("잘못된 공개 범위");
                });
    }
}
