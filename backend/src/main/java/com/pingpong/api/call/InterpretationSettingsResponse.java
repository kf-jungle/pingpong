package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "내 통역 설정.")
public record InterpretationSettingsResponse(
        @NotNull @Schema(description = "발화 언어") Lang speakLang,
        @NotNull @Schema(description = "수신 언어") Lang listenLang,
        @NotNull @Schema(description = "통역 사용 여부") Boolean interpretationOn,
        @NotNull @Schema(description = "목소리 복제 사용 여부") Boolean voiceCloneOn) {}
