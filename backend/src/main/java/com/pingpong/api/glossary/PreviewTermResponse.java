package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import org.jspecify.annotations.Nullable;

record PreviewTermResponse(
        @NotNull @Schema(description = "새로 만든 언어별 번역 표현") Map<Lang, String> translations,
        @NotNull @Schema(description = "지금 적용 중인 번역 표현. 없으면 빈 객체")
                Map<Lang, String> oldTranslations,
        @Nullable
                @Schema(
                        description = "지금 적용 중인 뜻. 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                String oldMeaning) {}
