package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "작성자")
public record MessageAuthor(
        @NotNull @Schema(description = "작성자의 사용자 ID", example = "u_1") String userId,
        @NotNull @Schema(description = "작성자의 닉네임", example = "민수") String nickname) {}
