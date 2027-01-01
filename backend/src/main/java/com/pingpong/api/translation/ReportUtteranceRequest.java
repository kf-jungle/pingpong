package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record ReportUtteranceRequest(
        @NotNull @Schema(description = "요청한 사람이 들은 언어", example = "en") Lang lang) {}
