package com.pingpong.api.friend;

import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(
        description =
                "친구 요청. `request_id`, `from_user`는 WebSocket `friend.requested` 이벤트에 있는 이름이다.")
record FriendRequestResponse(
        @NotNull @Schema(description = "친구 요청 ID", example = "fr_1") String requestId,
        @NotNull @Schema(description = "보낸 사용자") UserResponse fromUser,
        @NotNull @Schema(description = "받는 사용자 (제안)") UserResponse toUser,
        @NotNull @Schema(description = "요청 시각 (제안)") Instant createdAt) {}
