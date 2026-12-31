package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateCategoryRequest(
        @NotNull @Schema(description = "카테고리 이름. 1~26자", example = "배틀그라운드") String name) {}
