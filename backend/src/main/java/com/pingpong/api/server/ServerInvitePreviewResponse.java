package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record ServerInvitePreviewResponse(
        @NotNull @Schema(description = "서버 ID (제안)", example = "s_1") String serverId,
        @NotNull @Schema(description = "서버 이름 (제안)", example = "새벽 스쿼드") String name,
        @NotNull @Schema(description = "멤버 수 (제안)", example = "12") Integer memberCount,
        @Nullable @Schema(description = "이용 규칙. 없으면 `null`", example = "팀원을 존중해 주세요.") String rules,
        @NotNull @Schema(description = "규칙의 번호. 가입할 때 동의한 번호로 보낸다", example = "2")
                Integer rulesVersion) {}
