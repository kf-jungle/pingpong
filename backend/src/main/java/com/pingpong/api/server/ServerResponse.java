package com.pingpong.api.server;

import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "서버.")
record ServerResponse(
        @NotNull @Schema(description = "서버 ID", example = "s_1") String serverId,
        @NotNull @Schema(description = "서버 이름 (제안)", example = "새벽 스쿼드") String name,
        @NotNull @Schema(description = "서버 소유자의 사용자 ID (제안)", example = "u_1") String ownerUserId,
        @Nullable @Schema(description = "대표 게임 키. 고르지 않았으면 `null`", example = "pubg") String game,
        @NotNull @Schema(description = "공개 범위. `public`, `private`") Visibility visibility,
        @NotNull @Schema(description = "모든 멤버가 초대할 수 있는지. 새 서버는 `true`")
                Boolean membersCanInvite) {}
