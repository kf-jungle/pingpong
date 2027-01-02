package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record SeenRulesRequest(
        @NotNull @Schema(description = "화면에 보인 규칙의 번호", example = "2") Integer rulesVersion) {}
