package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

/** 다른 사람에게 보내는 값만 둔다. 이메일, 언어, 동의, 로그인 정보는 여기에 추가하지 않는다. */
@Schema(description = "다른 사람이 보는 프로필.")
record PublicProfileResponse(
        @NotNull @Schema(description = "사용자 ID", example = "u_1") String userId,
        @NotNull
                @Schema(
                        description = "보이는 이름. `server_id`를 보내면 그 서버의 닉네임, 정하지 않았으면 기본 닉네임",
                        example = "힐러민수")
                String nickname,
        @NotNull @Schema(description = "기본 닉네임", example = "민수") String accountNickname,
        @NotNull @Schema(description = "식별번호 4자리", example = "0427") String tag,
        @Nullable
                @Schema(description = "프로필 사진 주소. 없으면 `null`", requiredMode = RequiredMode.REQUIRED)
                String avatarUrl,
        @Nullable
                @Schema(
                        description = "자기소개. 정하지 않았거나 차단한 사이면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String bio,
        @Nullable
                @Schema(
                        description = "상태 메시지. 정하지 않았거나 차단한 사이면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String statusMessage) {}
