package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record InterpretationStatusData(
        @NotNull @Schema(description = "영향받는 참여자 ID 목록. Spring Boot가 전달할 대상 (제안)")
                List<String> participantIds,
        @NotNull @Schema(description = "`ok`, `failed`, `recovered`") InterpretationState state,
        @Nullable
                @Schema(
                        description =
                                "문제가 생긴 단계. `stt`, `translation`, `tts`. 정상이면 `null`. 워커 미입장·이탈은 Spring Boot가 "
                                        + "감지하므로 보내지 않음",
                        requiredMode = RequiredMode.REQUIRED)
                ModelStage stage) {}
