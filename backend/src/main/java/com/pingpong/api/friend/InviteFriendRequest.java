package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

record InviteFriendRequest(
        @NotBlank
                @Pattern(regexp = "[^\\x00]+")
                @Schema(description = "초대할 친구의 사용자 ID", example = "u_2")
                String userId,
        @NotBlank
                @Pattern(
                        regexp = "(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
                @Schema(description = "필수 UUID. 같은 초대를 재시도할 때 최초 요청 ID를 사용한다.")
                String requestId) {}
