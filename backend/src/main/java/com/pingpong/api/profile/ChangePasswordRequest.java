package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record ChangePasswordRequest(
        @Schema(
                        description = "현재 비밀번호. `has_password`가 `true`면 필수",
                        example = "<현재 비밀번호>",
                        format = "password")
                String currentPassword,
        @NotNull
                @Schema(
                        description = "새 비밀번호. 10~64자, 흔한 비밀번호는 쓸 수 없다",
                        example = "<새 비밀번호>",
                        format = "password")
                String newPassword) {}
