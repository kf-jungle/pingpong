package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import org.jspecify.annotations.Nullable;

record GlossaryTermResponse(
        @NotNull @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @Nullable
                @Schema(
                        description = "뜻",
                        example = "체력이 거의 없음",
                        requiredMode = RequiredMode.REQUIRED)
                String meaning,
        @NotNull @Schema(description = "언어 코드별 번역 표현") Map<Lang, String> translations) {}
