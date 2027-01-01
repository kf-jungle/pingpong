package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

record InviteFriendRequest(
        @NotBlank
                @Pattern(regexp = "[^\\x00]+")
                @Schema(description = "초대할 친구의 사용자 ID", example = "u_2")
                String userId,
        @Nullable
                @Pattern(
                        regexp = "(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
                @Schema(description = "재시도 시 같은 UUID를 보낸다. 생략하면 매번 새 초대다.")
                String requestId) {}
