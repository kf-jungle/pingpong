package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateChannelRequest(
        @NotNull @Schema(description = "채널 이름 (제안)", example = "모집") String name,
        @NotNull @Schema(description = "`text`, `voice`, `announcement` (제안)") ChannelType type,
        @Schema(description = "넣을 카테고리 ID (제안)", example = "cat_1") String categoryId) {}
