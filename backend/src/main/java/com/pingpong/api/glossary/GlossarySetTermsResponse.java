package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

record GlossarySetTermsResponse(@NotNull @Schema(description = "들어 있는 용어") List<SetTerm> items) {

    record SetTerm(
            @NotNull @Schema(description = "원래 표현", example = "개피") String sourceText,
            @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
            @Nullable
                    @Schema(
                            description = "모국어로 쓴 뜻. 입력하지 않았으면 `null`",
                            example = "체력이 거의 없음",
                            requiredMode = RequiredMode.REQUIRED)
                    String meaning,
            @NotNull @Schema(description = "언어 코드별 번역 표현") Map<Lang, String> translations,
            @Nullable
                    @Schema(
                            description = "팀원을 부르는 별명이면 그 사람의 닉네임. 별명이 아니면 `null`",
                            example = "Alex",
                            requiredMode = RequiredMode.REQUIRED)
                    String aliasOf) {}
}
