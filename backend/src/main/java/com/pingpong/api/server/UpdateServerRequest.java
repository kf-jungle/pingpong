package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.game.Games;
import com.pingpong.api.room.RoomLimits;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record UpdateServerRequest(
        @Nullable @Schema(description = "서버 이름. 1~26자", example = "새벽 스쿼드") String name,
        @Nullable @Schema(description = "대표 게임 키. `null`이면 지운다", example = "pubg") String game,
        @Nullable @Schema(description = "공개 범위. `public`, `private`") Visibility visibility,
        @Nullable @Schema(description = "모든 멤버가 초대할 수 있는지") Boolean membersCanInvite,
        @Schema(hidden = true) boolean changesGame) {
    private static final Set<String> FIELDS =
            Set.of("name", "game", "visibility", "members_can_invite");

    // 생략한 값과 null을 구분한다. 공식 표시처럼 바꿀 수 없는 값을 보내면 조용히 무시하지 않고 거절한다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateServerRequest parse(JsonNode input) {
        if (!input.isObject()
                || input.isEmpty()
                || !FIELDS.containsAll(input.propertyNames())
                || (input.has("name") && !input.get("name").isString())
                || (input.hasNonNull("game") && !input.get("game").isString())
                || (input.has("visibility") && !input.get("visibility").isString())
                || (input.has("members_can_invite")
                        && !input.get("members_can_invite").isBoolean())) {
            throw new IllegalArgumentException("서버 수정 요청 형식 오류");
        }
        var name = input.has("name") ? Names.trim(input.get("name").asString()) : null;
        var game = input.hasNonNull("game") ? input.get("game").asString() : null;
        if ((name != null && Names.invalid(name, RoomLimits.MAX_NAME_LENGTH))
                || (game != null && !Games.supports(game, null))) {
            throw new IllegalArgumentException("서버 이름 또는 게임 오류");
        }
        return new UpdateServerRequest(
                name,
                game,
                input.has("visibility") ? visibility(input.get("visibility").asString()) : null,
                input.has("members_can_invite")
                        ? input.get("members_can_invite").asBoolean()
                        : null,
                input.has("game"));
    }

    private static Visibility visibility(String value) {
        return switch (value) {
            case "public" -> Visibility.PUBLIC;
            case "private" -> Visibility.PRIVATE;
            default -> throw new IllegalArgumentException("잘못된 공개 범위");
        };
    }
}
