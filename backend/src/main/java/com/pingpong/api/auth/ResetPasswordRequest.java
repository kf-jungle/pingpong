package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record ResetPasswordRequest(
        @NotNull @Schema(description = "가입한 이메일", example = "user@example.com") String email,
        @NotNull @Schema(description = "이메일로 받은 6자리 인증번호", example = "<인증번호>") String code,
        @NotNull
                @Schema(
                        description = "새 비밀번호. 10~64자, 흔한 비밀번호는 쓸 수 없다",
                        example = "<새 비밀번호>",
                        format = "password")
                String newPassword) {}
