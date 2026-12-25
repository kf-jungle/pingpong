package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record FriendRequestListResponse(
        @NotNull @Schema(description = "받은 요청. 없으면 빈 배열 (제안)") List<FriendRequestResponse> received,
        @NotNull @Schema(description = "보낸 요청. 없으면 빈 배열 (제안)") List<FriendRequestResponse> sent) {}
