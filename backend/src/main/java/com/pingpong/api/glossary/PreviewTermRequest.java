package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

record PreviewTermRequest(
        @NotNull @Size(max = 100) @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @Nullable
                @Schema(
                        description =
                                "만들 표현의 언어. 생략하면 한국어 용어는 영어, 다른 언어의 용어는 한국어. `source_lang` 과 같으면 422")
                Lang targetLang,
        @NotNull @Size(max = 200) @Schema(description = "모국어로 쓴 뜻", example = "체력이 거의 없음")
                String meaning) {}
