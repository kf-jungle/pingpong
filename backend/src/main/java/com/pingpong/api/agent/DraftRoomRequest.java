package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

record DraftRoomRequest(
        @NotBlank
                @Size(max = 200)
                @Schema(description = "원하는 방을 설명한 문장", example = "에란겔 갈 사람 4명 모아줘")
                String text) {}
