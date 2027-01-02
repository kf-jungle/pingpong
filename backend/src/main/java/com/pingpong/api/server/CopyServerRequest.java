package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CopyServerRequest(
        @NotNull @Schema(description = "새 서버 이름. 1~26자", example = "새벽 스쿼드 2") String name) {}
