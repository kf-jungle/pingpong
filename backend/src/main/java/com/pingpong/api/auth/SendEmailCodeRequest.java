package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record SendEmailCodeRequest(
        @NotNull @Schema(description = "인증번호를 받을 이메일. 영문 주소만 받는다", example = "user@example.com")
                String email,
        @NotNull @Schema(description = "`signup`(가입), `password_reset`(비밀번호 찾기)")
                EmailCodePurpose purpose) {}
