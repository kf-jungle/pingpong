package com.pingpong.api.game;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateGameDraftRequest(
        @NotNull @Schema(description = "게임 이름", example = "새 게임 이름") String name,
        @NotNull @Schema Lang lang) {}
