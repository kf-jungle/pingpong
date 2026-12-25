package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record TranslateMessagesRequest(
        @NotNull @Schema(description = "번역할 메시지 ID. 최대 개수는 미정 (제안)") List<String> messageIds,
        @NotNull @Schema(description = "번역할 언어 (제안)") Lang lang) {}
