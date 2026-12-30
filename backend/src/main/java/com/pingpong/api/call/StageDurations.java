package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.PositiveOrZero;
import org.jspecify.annotations.Nullable;

@Schema(description = "단계별 처리 시간(밀리초) (제안)")
record StageDurations(
        @Nullable
                @PositiveOrZero
                @Schema(
                        description =
                                "말끝이 확인된 뒤 음성 인식을 더 기다린 시간. 그 전에 미리 끝냈으면 0, 결과가 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer stt,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description =
                                "인식 결과가 나온 뒤 번역을 더 기다린 시간. 그 전에 미리 끝냈으면 0, 결과가 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer translation,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description =
                                "합성을 맡긴 때부터 재생할 만큼 모일 때까지 걸린 시간. 실패했으면 실패할 때까지, 실행하지 않았으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer tts) {}
