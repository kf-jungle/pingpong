package com.pingpong.api.consent;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "동의 항목.")
public record Consents(
        @NotNull @Schema(description = "음성 AI 처리 동의. `false`면 입장 불가") Boolean aiProcessing,
        @NotNull @Schema(description = "목소리 샘플 사용 동의. `false`면 입장 불가") Boolean voiceSample,
        @NotNull @Schema(description = "대화 기록 저장 동의") Boolean transcript) {}
