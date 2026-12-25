package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;

record ResetPasswordRequest(
        @NotNull @Email @Schema(description = "가입한 이메일 (제안)", example = "user@example.com")
                String email,
        @NotNull @Schema(description = "이메일로 받은 인증번호 (제안)", example = "<인증번호>") String code,
        @NotNull @Schema(description = "새 비밀번호 (제안)", example = "<새 비밀번호>", format = "password")
                String newPassword) {}
