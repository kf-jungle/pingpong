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
                        description = "음성 인식 시간. 실행하지 않았으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer stt,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description = "번역 시간. 실행하지 않았으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer translation,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description = "음성 합성 시간. 실행하지 않았으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer tts) {}
