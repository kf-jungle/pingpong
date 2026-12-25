package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

record SendEmailCodeResponse(@NotNull @Schema(description = "인증번호 만료 시각 (제안)") Instant expiresAt) {}
