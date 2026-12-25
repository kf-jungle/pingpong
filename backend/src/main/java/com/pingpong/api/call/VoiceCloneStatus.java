package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "내 목소리 복제 상태. 등록한 샘플이 없으면 `null` (검토 중)")
public record VoiceCloneStatus(
        @NotNull @Schema(description = "목소리 샘플 ID (검토 중)", example = "vs_123") String voiceSampleId,
        @NotNull @Schema(description = "`collecting`, `ready`, `failed` (검토 중)")
                VoiceCloneState state,
        @NotNull @Min(1) @Max(5) @Schema(description = "시도 횟수. 1~5 (검토 중)", example = "1")
                Integer attempt,
        @Nullable
                @Schema(
                        description = "실패 사유. 실패하지 않았으면 `null` (검토 중)",
                        requiredMode = RequiredMode.REQUIRED)
                String reason) {}
