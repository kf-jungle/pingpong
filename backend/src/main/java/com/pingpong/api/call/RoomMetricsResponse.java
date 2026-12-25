package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record RoomMetricsResponse(
        @NotNull @Schema(description = "지연 계산에 사용한 발화 수 (제안)", example = "42")
                Integer utteranceCount,
        @Nullable
                @Schema(
                        description = "통역 지연의 중앙값(P50, 밀리초). 측정한 발화가 없으면 `null` (제안)",
                        example = "680",
                        requiredMode = RequiredMode.REQUIRED)
                Integer latencyP50Ms,
        @Nullable
                @Schema(
                        description = "통역 지연의 95번째 백분위수(P95, 밀리초). 측정한 발화가 없으면 `null` (제안)",
                        example = "970",
                        requiredMode = RequiredMode.REQUIRED)
                Integer latencyP95Ms) {}
