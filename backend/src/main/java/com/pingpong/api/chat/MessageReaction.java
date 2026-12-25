package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record MessageReaction(
        @NotNull @Schema(description = "이모지", example = "👍") String emoji,
        @NotNull @Schema(description = "반응한 사람 수", example = "2") Integer count,
        @NotNull @Schema(description = "내가 반응했는지 여부") Boolean mine) {}
