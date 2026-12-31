package com.pingpong.api.friend;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

record SendFriendRequest(
        @NotBlank @Schema(description = "상대 닉네임", example = "Emma") String nickname,
        @NotNull
                @Pattern(regexp = "^\\d{4}$")
                @Schema(description = "상대 식별번호 4자리", example = "1183")
                String tag) {}
