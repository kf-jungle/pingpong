package com.pingpong.api.translation;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record MessageTranslationResponse(
        @NotNull @Schema(description = "메시지 ID", example = "m_1") String messageId,
        @NotNull
                @Schema(
                        description =
                                "`ok`, `failed`(다시 요청할 수 있음), `skipped`(번역하지 않는 글), `limited`(오늘 횟수를 다 씀)")
                TranslationStatus status,
        @Nullable
                @Schema(
                        description = "번역문. `ok`가 아니면 `null`",
                        example = "Let's meet at 9 <@u_2>",
                        requiredMode = RequiredMode.REQUIRED)
                String text) {}
