package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(description = "통역 정상·장애·복구. 영향받는 사람에게 전달한다")
record InterpretationStatusEvent(
        @NotNull @Schema(description = "이벤트 ID. 재전송할 때도 같은 값 사용") String eventId,
        @NotNull @Schema(description = "방 ID") String roomId,
        @NotNull @Schema(description = "이벤트가 발생한 시각") Instant at,
        @NotNull @Valid @Schema InterpretationStatusData data)
        implements AiEvent {}
