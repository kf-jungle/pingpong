package com.pingpong.api.file;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

record CreateFileResponse(
        @NotNull @Schema(description = "파일 ID. 메시지 전송의 `file_ids`에 사용 (검토 중)", example = "f_1")
                String fileId,
        @NotNull
                @Schema(
                        description = "S3 업로드용 서명 URL(Presigned URL) (검토 중)",
                        example = "<S3 업로드 주소>")
                String uploadUrl,
        @NotNull @Schema(description = "업로드 주소 만료 시각 (검토 중)") Instant expiresAt) {}
