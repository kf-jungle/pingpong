package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateServerRequest(
        @NotNull @Schema(description = "서버 이름. 1~26자", example = "새벽 스쿼드") String name,
        @Schema(description = "처음에 만들 채널 구성. `empty`, `friends`, `community`. 생략하면 `empty`")
                ServerTemplate template) {}
