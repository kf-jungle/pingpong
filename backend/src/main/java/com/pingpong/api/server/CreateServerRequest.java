package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateServerRequest(
        @NotNull @Schema(description = "서버 이름 (제안)", example = "새벽 스쿼드") String name) {}
