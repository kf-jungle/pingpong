package com.pingpong.api.game;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

record CreateGameDraftResponse(
        @Schema(description = "초안 ID", example = "gd_1") String draftId,
        @Schema(description = "연결한 용어 팩") List<String> packs,
        @Schema(description = "부족한 용어 초안") List<GameDraftTerm> terms,
        @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "이미 등록된 게임일 때의 게임 키")
                String game) {}
