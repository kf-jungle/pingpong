package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "서버.")
record ServerResponse(
        @NotNull @Schema(description = "서버 ID", example = "s_1") String serverId,
        @NotNull @Schema(description = "서버 이름 (제안)", example = "새벽 스쿼드") String name,
        @NotNull @Schema(description = "서버 소유자의 사용자 ID (제안)", example = "u_1")
                String ownerUserId) {}
