package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "방.")
public record RoomResponse(
        @NotNull @Schema(description = "방 이름", example = "에란겔 스쿼드") String name,
        @NotNull @Schema(description = "게임 키", example = "pubg") String game,
        @Nullable
                @Schema(
                        description = "맵 키. 선택하지 않으면 `null`",
                        example = "erangel",
                        requiredMode = RequiredMode.REQUIRED)
                String map,
        @Nullable
                @Schema(description = "임시방 정원. 서버 음성방은 null", requiredMode = RequiredMode.REQUIRED)
                Integer capacity,
        @NotNull @Schema(description = "공개 범위. `public`, `private`") Visibility visibility,
        @NotNull @Schema(description = "기능별 허용 범위. 값은 `host`, `all`") RoomPermissions permissions,
        @NotNull
                @Schema(
                        description = "방장의 참여자 ID. 임시 방은 회원 우선, 같은 유형이면 입장순으로 승계한다.",
                        example = "p_1")
                String hostParticipantId,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) VoiceChannel voiceChannel) {
    public RoomResponse(
            String name,
            String game,
            @Nullable String map,
            Integer capacity,
            Visibility visibility,
            RoomPermissions permissions,
            String hostParticipantId) {
        this(name, game, map, capacity, visibility, permissions, hostParticipantId, null);
    }
}
