package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record LoginRequest(
        @NotNull @Schema(description = "가입한 이메일", example = "user@example.com") String email,
        @NotNull @Schema(description = "비밀번호", example = "<비밀번호>", format = "password")
                String password) {}
