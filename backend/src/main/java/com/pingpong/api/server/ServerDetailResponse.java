package com.pingpong.api.server;

import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record ServerDetailResponse(
        @NotNull @Schema(description = "서버 정보") ServerResponse server,
        @Schema(description = "내가 카테고리와 채널을 만들 수 있는지. 지금은 소유자만 `true`") boolean canCreateChannel,
        @Schema(description = "내가 `channels`에 있는 채널의 이름을 바꾸거나 지울 수 있는지. 소유자, 관리자, 채널 관리가 켜진 역할")
                boolean canManageChannels,
        @NotNull @Schema(description = "카테고리. 없으면 빈 배열") List<CategoryResponse> categories,
        @NotNull @Schema(description = "채널. 없으면 빈 배열") List<ChannelResponse> channels,
        @NotNull @Schema(description = "멤버. 소유자가 먼저 나온다. `status`는 아직 보내지 않는다")
                List<UserResponse> members,
        boolean voiceRoomsEnabled,
        @NotNull @Schema(description = "가입 안내") ServerOnboardingResponse onboarding) {}
