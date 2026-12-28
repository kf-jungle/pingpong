package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import org.jspecify.annotations.Nullable;

@Schema(description = "용어. `source_text`와 `source_lang`이 모두 같으면 같은 용어로 본다.")
public record TermResponse(
        @NotNull @Schema(description = "용어 ID", example = "t_1") String termId,
        @NotNull @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @Nullable
                @Schema(
                        description = "모국어로 쓴 뜻. 입력하지 않았으면 `null`",
                        example = "체력이 거의 없음",
                        requiredMode = RequiredMode.REQUIRED)
                String meaning,
        @NotNull @Schema(description = "언어 코드별 번역 표현") Map<Lang, String> translations,
        @NotNull @Schema(description = "등록한 참여자 ID", example = "p_1") String createdBy) {}
