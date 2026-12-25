package com.pingpong.api.translation;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record MessageTranslationResponse(
        @NotNull @Schema(description = "메시지 ID (제안)", example = "m_1") String messageId,
        @NotNull @Schema(description = "`ok`, `failed` (제안)") TranslationStatus status,
        @Nullable
                @Schema(
                        description = "번역문. 실패하면 `null` (제안)",
                        example = "Let's meet at 9 <@u_2>",
                        requiredMode = RequiredMode.REQUIRED)
                String text) {}
