package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "카테고리.")
record CategoryResponse(
        @NotNull @Schema(description = "카테고리 ID (제안)", example = "cat_1") String categoryId,
        @NotNull @Schema(description = "카테고리 이름 (제안)", example = "배틀그라운드") String name) {}
