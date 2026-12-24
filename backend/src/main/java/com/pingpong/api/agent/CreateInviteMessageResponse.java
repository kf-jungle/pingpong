package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateInviteMessageResponse(
        @NotNull @Schema(description = "문구의 언어 (제안)") Lang lang,
        @NotNull @Schema(description = "초대 문구 (제안)", example = "Join our Erangel squad!")
                String text) {}
