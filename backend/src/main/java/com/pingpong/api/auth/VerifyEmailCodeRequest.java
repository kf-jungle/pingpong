package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record VerifyEmailCodeRequest(
        @NotNull @Schema(description = "인증번호를 받은 이메일", example = "user@example.com") String email,
        @NotNull @Schema(description = "이메일로 받은 6자리 인증번호. 앞자리 0을 유지하는 문자열", example = "<인증번호>")
                String code) {}
