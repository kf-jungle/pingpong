package com.pingpong.api.agent;

import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record DraftRoomResponse(
        @NotNull @Schema(description = "방 이름. 정할 말이 없으면 적은 문장", example = "에란겔 스쿼드") String name,
        @Nullable
                @Schema(
                        description = "게임 키. 문장에서 찾지 못하면 `null`",
                        example = "pubg",
                        requiredMode = RequiredMode.REQUIRED)
                String game,
        @Nullable
                @Schema(
                        description = "맵 키. 문장에서 찾지 못하면 `null`",
                        example = "erangel",
                        requiredMode = RequiredMode.REQUIRED)
                String map,
        @Nullable
                @Schema(
                        description = "정원. 문장에서 찾지 못하면 `null`",
                        example = "4",
                        requiredMode = RequiredMode.REQUIRED)
                Integer capacity,
        @Nullable
                @Schema(
                        description = "공개 범위. 문장에서 찾지 못하면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Visibility visibility) {

    /** 문장에 없던 게임을 되물어 정했다. */
    DraftRoomResponse playing(String game) {
        return new DraftRoomResponse(name, game, null, capacity, visibility);
    }
}
