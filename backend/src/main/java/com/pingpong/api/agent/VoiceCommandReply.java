package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "요청자에게 읽어 줄 말. 없으면 `null`")
record VoiceCommandReply(
        @NotNull @Schema(description = "읽어 줄 문장", example = "누구 소리를 줄일까요?") String text,
        @NotNull @Schema(description = "문장의 언어") Lang lang) {}
