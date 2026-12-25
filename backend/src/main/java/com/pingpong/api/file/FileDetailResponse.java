package com.pingpong.api.file;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

record FileDetailResponse(
        @NotNull @Schema(description = "파일 ID (검토 중)", example = "f_1") String fileId,
        @NotNull @Schema(description = "원래 파일 이름 (검토 중)", example = "route.png") String fileName,
        @NotNull @Schema(description = "MIME 형식 (검토 중)", example = "image/png") String contentType,
        @NotNull @Schema(description = "파일 크기(바이트) (검토 중)", example = "182044") Long sizeBytes,
        @NotNull
                @Schema(
                        description =
                                "검사 상태. `pending`(검사 전), `ready`(다운로드 가능), `rejected`(차단) (제안)")
                FileStatus status,
        @Nullable
                @Schema(
                        description = "S3 다운로드용 서명 URL. `status`가 `ready`가 아니면 `null` (제안)",
                        example = "<S3 다운로드 주소>",
                        requiredMode = RequiredMode.REQUIRED)
                String downloadUrl,
        @Nullable
                @Schema(
                        description = "다운로드 주소 만료 시각. 주소가 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Instant expiresAt) {}
