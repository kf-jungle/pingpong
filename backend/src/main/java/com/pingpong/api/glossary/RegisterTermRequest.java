package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;

/** 용어는 발화마다 원문에서 찾고 번역 지시문에도 들어간다. 길면 방 전체의 통역이 느려져서 길이를 제한한다. */
record RegisterTermRequest(
        @NotNull @Size(max = 100) @Schema(description = "원래 표현", example = "개피") String sourceText,
        @NotNull @Schema(description = "원래 표현의 언어") Lang sourceLang,
        @Size(max = 200)
                @Schema(
                        description = "모국어로 쓴 뜻. 보내지 않으면 전에 쓴 뜻을 남기고, 빈 글자면 지운다",
                        example = "체력이 거의 없음")
                String meaning,
        @NotNull @Schema(description = "언어 코드별 번역 표현. 별명이면 서버가 닉네임으로 채우므로 빈 객체로 보낸다")
                Map<Lang, @Size(max = 100) String> translations,
        @Schema(description = "화면에서 보고 있던 기존 번역. 그사이 다른 사람이 바꿨는지 확인하는 데 사용")
                Map<Lang, String> oldTranslations,
        @Schema(
                        description =
                                "모든 게임에서 쓸지. `false`면 지금 방의 게임에서만 쓴다. 생략하면 새 용어는 `false`, 있던 용어는 그대로 둔다. 게임을 고르지 않은 음성방에서는 항상 `true`로 저장한다")
                Boolean allGames,
        @Schema(description = "화면에서 보고 있던 방의 게임. 그사이 게임이 바뀌었는지 확인하는 데 사용", example = "pubg")
                String game,
        @Schema(
                        description =
                                "팀원을 부르는 별명이면 그 사람의 참여자 ID. 지금 방에 있는 사람만 고를 수 있다. 별명은 모든 게임에서 쓰며, 보내지 않으면 별명이 아닌 용어로 저장한다",
                        example = "p_2")
                String aliasParticipantId) {}
