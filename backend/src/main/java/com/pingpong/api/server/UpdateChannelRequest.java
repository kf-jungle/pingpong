package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record UpdateChannelRequest(
        @NotNull @Schema(description = "새 채널 이름. 1~26자", example = "새벽 배그") String name) {}
