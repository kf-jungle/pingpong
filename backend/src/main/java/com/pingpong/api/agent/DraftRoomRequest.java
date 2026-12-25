package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record DraftRoomRequest(
        @NotNull @Schema(description = "원하는 방을 설명한 문장 (제안)", example = "에란겔 갈 사람 4명 모아줘")
                String text,
        @NotNull @Schema(description = "문장의 언어 (제안)") Lang lang) {}
