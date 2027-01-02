package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

record AgentMessageRequest(
        @NotBlank @Size(max = 64) @Schema(description = "요청 ID. 다시 보낼 때는 같은 값을 쓴다", example = "e_7")
                String eventId,
        @Nullable
                @Schema(
                        description = "되묻기에 대한 답이면 그 명령 ID. 새 명령이면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String commandId,
        @NotBlank
                @Size(max = 200)
                // PostgreSQL 문자열에는 NUL 을 넣을 수 없다.
                @Pattern(regexp = "[^\\x00]+")
                @Schema(description = "적은 글. `/`로 시작하면 슬래시 명령", example = "/음량 민재 40")
                String text) {

    /** 적은 글이 로그에 남지 않게 한다. */
    @Override
    public String toString() {
        return "AgentMessageRequest[eventId=" + eventId + "]";
    }
}
