package com.pingpong.api.voice;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

record CreateVoiceSampleResponse(
        @NotNull
                @Schema(
                        description = "목소리 샘플 ID. 입장 요청의 `voice_sample_id`에 사용 (검토 중)",
                        example = "vs_123")
                String voiceSampleId,
        @NotNull
                @Schema(
                        description = "S3 업로드용 서명 URL(Presigned URL) (검토 중)",
                        example = "<S3 업로드 주소>")
                String uploadUrl,
        @NotNull @Schema(description = "업로드 주소 만료 시각 (검토 중)") Instant expiresAt) {}
