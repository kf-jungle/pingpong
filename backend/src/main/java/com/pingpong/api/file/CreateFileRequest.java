package com.pingpong.api.file;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateFileRequest(
        @NotNull @Schema(description = "파일 이름 (검토 중)", example = "route.png") String fileName,
        @NotNull @Schema(description = "MIME 형식 (검토 중)", example = "image/png") String contentType,
        @NotNull @Schema(description = "파일 크기(바이트) (검토 중)", example = "182044") Long sizeBytes) {}
