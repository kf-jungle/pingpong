package com.pingpong.api.room;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

record IssueInviteCodeResponse(
        @NotNull
                @Pattern(regexp = "^\\d{6}$")
                @Schema(description = "6자리 코드. 앞자리 0을 유지하는 문자열", example = "042731")
                String roomCode) {}
