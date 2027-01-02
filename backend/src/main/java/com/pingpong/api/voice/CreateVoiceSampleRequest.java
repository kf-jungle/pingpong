package com.pingpong.api.voice;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import tools.jackson.databind.annotation.JsonDeserialize;

record CreateVoiceSampleRequest(
        @NotNull @Schema(description = "파일 이름 (검토 중)", example = "voice.webm") String fileName,
        @NotNull @Schema(description = "MIME 형식 (검토 중)", example = "audio/webm") String contentType,
        @NotNull
                @Schema(description = "파일 크기(바이트) (검토 중)", example = "48000")
                @JsonDeserialize(using = VoiceInput.Bytes.class)
                Long sizeBytes,
        @jakarta.validation.constraints.Size(min = 1, max = 128) String saveToAccountId) {}
