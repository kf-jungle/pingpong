package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateChannelRequest(
        @NotNull @Schema(description = "채널 이름. 1~26자", example = "모집") String name,
        @NotNull @Schema(description = "`text`, `voice`, `announcement`") ChannelType type,
        @Schema(description = "넣을 카테고리 ID. 생략하면 카테고리 없이 만든다", example = "cat_1")
                String categoryId) {}
