package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

record InviteFriendRequest(
        @NotBlank @Schema(description = "초대할 친구의 사용자 ID", example = "u_2") String userId,
        @NotNull @Schema(description = "같은 초대를 다시 요청할 때 최초 UUID를 사용") UUID requestId) {}
