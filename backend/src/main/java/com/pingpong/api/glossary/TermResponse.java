package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import org.jspecify.annotations.Nullable;

@Schema(
        description =
                "용어. `source_lang`이 같고 띄어쓰기와 대소문자를 무시한 `source_text`가 같으면 같은 용어로 본다. 응답의"
                        + " `source_text`는 먼저 등록된 표현이라 보낸 글자와 다를 수 있으니, 목록에서는 `term_id`로 찾는다.")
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
        @Nullable
                @Schema(
                        description =
                                "팀원을 부르는 별명이면 그 사람의 닉네임. 이때 `translations`는 모두 이 닉네임이다. 별명이 아니면 `null`",
                        example = "Alex",
                        requiredMode = RequiredMode.REQUIRED)
                String aliasOf,
        @Schema(description = "모든 게임에서 쓰는지. `false`면 지금 방의 게임에서만 쓴다") boolean allGames,
        @NotNull @Schema(description = "등록한 참여자 ID", example = "p_1") String createdBy) {}
