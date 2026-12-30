package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record GoogleSignupStatus(
        @NotNull
                @Schema(
                        description = "이 가입 시도의 ID. 가입을 마칠 때 그대로 보낸다",
                        example = "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58")
                String signupId,
        @NotNull @Schema(description = "Google 이 확인한 이메일", example = "user@example.com")
                String email) {}
