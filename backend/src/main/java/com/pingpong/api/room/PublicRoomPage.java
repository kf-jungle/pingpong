package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record PublicRoomPage(
        @NotNull List<PublicRoomResponse> items,
        @Nullable @Schema(description = "다음 페이지 커서", requiredMode = RequiredMode.REQUIRED)
                String nextBefore,
        @Nullable
                @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(description = "요약 조회 때만 반환하는 참여 가능한 공개 파티 수")
                Long total) {}
