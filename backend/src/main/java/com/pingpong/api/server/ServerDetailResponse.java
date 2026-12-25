package com.pingpong.api.server;

import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record ServerDetailResponse(
        @NotNull @Schema(description = "서버 정보 (제안)") ServerResponse server,
        @NotNull @Schema(description = "카테고리. 없으면 빈 배열 (제안)") List<CategoryResponse> categories,
        @NotNull @Schema(description = "채널. 없으면 빈 배열 (제안)") List<ChannelResponse> channels,
        @NotNull @Schema(description = "멤버. `status`를 포함 (제안)") List<UserResponse> members) {}
