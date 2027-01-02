package com.pingpong.api.profile;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

/** 다른 사람에게 보내는 UserResponse 와 나눈다. 이메일과 동의가 친구 목록에 섞여 나가지 않게 하기 위해서다. */
@Schema(description = "내 정보. 본인에게만 보낸다.")
public record MyProfileResponse(
        @NotNull @Schema(description = "사용자 ID", example = "u_1") String userId,
        @NotNull @Schema(description = "닉네임", example = "민수") String nickname,
        @NotNull @Schema(description = "식별번호 4자리. 닉네임을 바꿔도 그대로다", example = "0427") String tag,
        @Nullable
                @Schema(description = "프로필 사진 주소. 없으면 `null`", requiredMode = RequiredMode.REQUIRED)
                String avatarUrl,
        @NotNull @Schema(description = "비밀번호 설정 여부") Boolean hasPassword,
        @Nullable
                @Schema(
                        description = "이메일",
                        example = "user@example.com",
                        requiredMode = RequiredMode.REQUIRED)
                String email,
        @Nullable @Schema(description = "마지막으로 고른 발화 언어", requiredMode = RequiredMode.REQUIRED)
                Lang speakLang,
        @Nullable @Schema(description = "마지막으로 고른 수신 언어", requiredMode = RequiredMode.REQUIRED)
                Lang listenLang,
        @Nullable
                @Schema(
                        description = "AI 음성 처리 동의. 계정에서 받은 적이 없거나 예전 안내에 동의했으면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Boolean aiProcessing,
        @NotNull
                @Schema(
                        description = "내가 고른 활동 상태. 다른 사람에게는 접속해 있을 때만 이 값으로 보인다",
                        allowableValues = {"online", "away", "in_game", "dnd", "offline"})
                String status,
        @Nullable @Schema(description = "자기소개. 없으면 `null`", requiredMode = RequiredMode.REQUIRED)
                String bio,
        @Nullable @Schema(description = "상태 메시지. 없으면 `null`", requiredMode = RequiredMode.REQUIRED)
                String statusMessage) {}
