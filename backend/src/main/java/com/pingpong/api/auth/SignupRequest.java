package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;

record SignupRequest(
        @NotNull @Email @Schema(description = "인증번호를 받은 이메일 (제안)", example = "user@example.com")
                String email,
        @NotNull @Schema(description = "이메일로 받은 인증번호. 앞자리 0을 유지하는 문자열 (제안)", example = "<인증번호>")
                String code,
        @NotNull
                @Schema(
                        description = "비밀번호. 길이와 문자 규칙은 미정 (제안)",
                        example = "<비밀번호>",
                        format = "password")
                String password,
        @NotNull @Schema(description = "닉네임. 식별번호는 서버가 정함 (제안)", example = "민수") String nickname) {}
