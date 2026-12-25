package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record VoiceCommandResponse(
        @NotNull @Schema(description = "명령 ID", example = "cmd_1") String commandId,
        @NotNull
                @Schema(
                        description =
                                "처리 상태. `done`(실행 완료), `clarifying`(되묻고 답을 기다림), `needs_confirm`(요청한 사람의 확인을 "
                                        + "기다림), `rejected`(권한 없음, 값 오류), `cancelled`(거절, 새 명령, 시간 초과), `failed`(실행 실패 "
                                        + "또는 결과 확인 불가)")
                VoiceCommandState state,
        @Nullable @Schema(description = "실패했을 때의 에러 코드", requiredMode = RequiredMode.REQUIRED)
                String code,
        @Nullable
                @Schema(
                        description = "요청자에게 읽어 줄 말. 없으면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                VoiceCommandReply reply) {}
