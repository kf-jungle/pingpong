package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "서버 초대 링크 생성 요청.")
record CreateServerInviteRequest(
        @NotNull
                @Schema(
                        description = "쓸 수 있는 기간. `day` 1일, `week` 7일, `never` 지울 때까지",
                        example = "week")
                InviteExpiry expiresIn) {}
