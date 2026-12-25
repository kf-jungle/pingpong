package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

record QualityRecordedData(
        @NotNull @Schema(description = "발화 ID (검토 중)") String utteranceId,
        @NotNull @Schema(description = "실제 말끝에 해당하는 마지막 음성 프레임의 추정 시각 (검토 중)")
                Instant speechEndedAt,
        @NotNull @Schema(description = "발화 종료를 판정한 시각 (검토 중)") Instant endpointDetectedAt,
        @NotNull @Valid @Schema(description = "단계별 처리 시간(밀리초). 수신 언어가 여러 개일 때의 기록 단위는 미정 (제안)")
                StageDurations stageMs,
        @Nullable
                @Schema(
                        description = "실패한 단계. `stt`, `translation`, `tts`. 모두 성공하면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                ModelStage failedStage) {}
