package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record InviteFriendRequest(
        @NotNull @Schema(description = "초대할 친구의 사용자 ID (제안)", example = "u_2") String userId) {}
