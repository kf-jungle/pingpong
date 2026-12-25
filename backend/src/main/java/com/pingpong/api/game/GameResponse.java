package com.pingpong.api.game;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record GameResponse(
        @NotNull @Schema(description = "게임 키", example = "pubg") String game,
        @NotNull @Schema(description = "게임 표시 이름 (제안)", example = "배틀그라운드") String name,
        @NotNull @Schema(description = "맵 목록. 없으면 빈 배열 (제안)") List<GameMapResponse> maps) {}
