package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record ServerInvitePreviewResponse(
        @NotNull @Schema(description = "서버 ID (제안)", example = "s_1") String serverId,
        @NotNull @Schema(description = "서버 이름 (제안)", example = "새벽 스쿼드") String name,
        @NotNull @Schema(description = "멤버 수 (제안)", example = "12") Integer memberCount) {}
