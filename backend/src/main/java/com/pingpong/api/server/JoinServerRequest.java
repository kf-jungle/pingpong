package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record JoinServerRequest(
        @NotNull @Schema(description = "가입 확인 창을 연 회원 ID. 세션과 일치하는지 확인할 때만 사용", example = "u_1")
                String expectedUserId) {}
