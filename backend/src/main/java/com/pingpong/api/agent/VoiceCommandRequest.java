package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record VoiceCommandRequest(
        @NotNull @Schema(description = "요청 ID. 같은 발화를 재전송할 때는 같은 값 사용", example = "e_7")
                String eventId,
        @Nullable
                @Schema(
                        description = "되묻기에 대한 답이면 앞에서 받은 명령 ID. 새 명령이면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String commandId,
        @NotNull @Schema(description = "방 ID", example = "r_1") String roomId,
        @NotNull @Schema(description = "명령을 요청한 참여자 ID", example = "p_1") String participantId,
        @NotNull @Schema(description = "발화 언어") Lang lang,
        @NotNull @Schema(description = "글자로 바꾼 발화", example = "소리 반으로 줄여 줘") String text) {}
