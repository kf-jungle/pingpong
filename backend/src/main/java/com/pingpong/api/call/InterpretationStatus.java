package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "통역 상태 (검토 중)")
public record InterpretationStatus(
        @NotNull @Schema(description = "`ok`, `failed`, `recovered` (검토 중)")
                InterpretationState state,
        @Nullable
                @Schema(
                        description =
                                "문제가 생긴 단계. `stt`, `translation`, `tts`, `worker`(워커 미입장·이탈). 정상이면 `null` (검토 "
                                        + "중)",
                        requiredMode = RequiredMode.REQUIRED)
                InterpretationStage stage) {
    public static InterpretationStatus ok() {
        return new InterpretationStatus(InterpretationState.OK, null);
    }
}
