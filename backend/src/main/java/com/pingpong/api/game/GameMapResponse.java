package com.pingpong.api.game;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record GameMapResponse(
        @NotNull @Schema(description = "맵 키", example = "erangel") String map,
        @NotNull @Schema(description = "맵 표시 이름 (제안)", example = "에란겔") String name) {}
