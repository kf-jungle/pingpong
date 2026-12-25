package com.pingpong.api.file;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "파일. 명세서에는 등록 요청의 필드만 있다. 메시지의 `files` 항목 형식은 이 객체로 제안한다.")
public record FileResponse(
        @NotNull @Schema(description = "파일 ID (검토 중)", example = "f_1") String fileId,
        @NotNull @Schema(description = "원래 파일 이름 (검토 중)", example = "route.png") String fileName,
        @NotNull @Schema(description = "MIME 형식 (검토 중)", example = "image/png") String contentType,
        @NotNull @Schema(description = "파일 크기(바이트) (검토 중)", example = "182044") Long sizeBytes,
        @NotNull
                @Schema(
                        description =
                                "검사 상태. `pending`(검사 전), `ready`(다운로드 가능), `rejected`(차단) (제안)")
                FileStatus status) {}
