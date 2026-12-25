package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record PreviewTermRequest(
        @NotNull @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @NotNull @Schema(description = "모국어로 쓴 뜻", example = "체력이 거의 없음") String meaning) {}
