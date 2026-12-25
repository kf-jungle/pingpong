package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record VoiceCloneStatusData(
        @NotNull @Schema(description = "목소리 샘플을 등록한 참여자 ID") String participantId,
        @NotNull @Schema(description = "목소리 샘플 ID") String voiceSampleId,
        @NotNull @Schema(description = "`collecting`, `ready`, `failed`") VoiceCloneState state,
        @NotNull @Min(1) @Max(5) @Schema(description = "시도 횟수. 1~5") Integer attempt,
        @Nullable
                @Schema(
                        description = "마지막 시도의 실패 사유. 없으면 `null`. `TOO_NOISY` 외의 값은 미정",
                        requiredMode = RequiredMode.REQUIRED)
                String reason) {}
