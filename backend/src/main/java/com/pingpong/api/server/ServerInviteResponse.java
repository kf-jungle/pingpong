package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

@Schema(description = "서버 초대 링크.")
record ServerInviteResponse(
        @NotNull @Schema(description = "초대 코드. 경로의 `{code}`에 사용", example = "Qm4Zt8") String code,
        @NotNull @Schema(description = "공유할 링크 (제안)", example = "https://<서비스 주소>/s/Qm4Zt8")
                String inviteUrl,
        @NotNull @Schema(description = "만든 사람의 사용자 ID (제안)", example = "u_1") String createdBy,
        @Nullable
                @Schema(
                        description = "만료 시각. 만료 기한이 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Instant expiresAt,
        @Schema(description = "내가 지울 수 있는지. 만든 사람과 서버 소유자만 `true`") boolean canDelete) {}
