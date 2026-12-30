package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record GoogleSignupStatus(
        @NotNull @Schema(description = "Google 이 확인한 이메일", example = "user@example.com")
                String email) {}
