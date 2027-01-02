package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record ServerDetailResponse(
        @NotNull @Schema(description = "서버 정보") ServerResponse server,
        @Schema(description = "내가 카테고리와 채널을 만들 수 있는지. 지금은 소유자만 `true`") boolean canCreateChannel,
        @NotNull @Schema(description = "카테고리. 없으면 빈 배열") List<CategoryResponse> categories,
        @NotNull @Schema(description = "채널. 없으면 빈 배열") List<ChannelResponse> channels,
        @NotNull @Schema(description = "멤버. 소유자가 먼저 나온다. `status`는 아직 보내지 않는다")
                List<Member> members,
        boolean voiceRoomsEnabled,
        @NotNull @Schema(description = "가입 안내") ServerOnboardingResponse onboarding) {

    record Member(
            @NotNull @Schema(description = "사용자 ID", example = "u_1") String userId,
            @NotNull @Schema(description = "이 서버에서 보이는 이름. 정하지 않았으면 기본 닉네임", example = "힐러민수")
                    String nickname,
            @NotNull @Schema(description = "기본 닉네임", example = "민수") String accountNickname,
            @NotNull @Schema(description = "식별번호 4자리", example = "0427") String tag,
            @Nullable
                    @Schema(
                            description = "프로필 사진 주소. 없으면 `null`",
                            requiredMode = RequiredMode.REQUIRED)
                    String avatarUrl) {}
}
