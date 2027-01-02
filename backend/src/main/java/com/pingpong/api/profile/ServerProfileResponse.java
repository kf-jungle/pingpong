package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "이 서버에서만 쓰려고 직접 정한 내 프로필. `null`이면 기본 프로필이 보인다.")
record ServerProfileResponse(
        @NotNull @Schema(description = "서버 ID", example = "s_1") String serverId,
        @Nullable
                @Schema(
                        description = "서버 닉네임",
                        example = "힐러민수",
                        requiredMode = RequiredMode.REQUIRED)
                String nickname,
        @Nullable @Schema(description = "서버 자기소개", requiredMode = RequiredMode.REQUIRED)
                String bio) {}
