package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

record PreviewTermRequest(
        @NotNull @Size(max = 100) @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @NotNull @Size(max = 200) @Schema(description = "모국어로 쓴 뜻", example = "체력이 거의 없음")
                String meaning) {}
