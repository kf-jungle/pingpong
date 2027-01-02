package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record JoinServerRequest(
        @NotNull @Schema(description = "가입 확인 창을 연 회원 ID. 세션과 일치하는지 확인할 때만 사용", example = "u_1")
                String expectedUserId,
        @Nullable @Schema(description = "읽고 동의한 규칙의 번호. 규칙이 없는 서버는 생략한다", example = "2")
                Integer rulesVersion) {}
