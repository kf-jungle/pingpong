package com.pingpong.api.game;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;

record GameDraftTerm(
        @Schema(example = "궁") String sourceText,
        @Schema Lang sourceLang,
        @Schema(example = "가장 강한 기술") String meaning,
        @Schema Map<Lang, String> translations) {}
