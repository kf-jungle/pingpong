package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record UpdateChannelResponse(
        @NotNull @Schema(description = "채널 ID", example = "c_2") String channelId,
        @NotNull @Schema(description = "저장한 이름. 앞뒤 공백은 뺀다", example = "새벽 배그") String name) {}
