package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;

record UpdateInterpretationSettingsRequest(
        @Schema(description = "발화 언어") Lang speakLang,
        @Schema(description = "수신 언어") Lang listenLang,
        @Schema(description = "통역 사용 여부") Boolean interpretationOn,
        @Schema(description = "목소리 복제 사용 여부") Boolean voiceCloneOn) {}
