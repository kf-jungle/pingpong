package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(description = "목소리 복제 상태. 저장한 뒤 본인에게 전달한다")
record VoiceCloneStatusEvent(
        @NotNull @Schema(description = "이벤트 ID. 재전송할 때도 같은 값 사용") String eventId,
        @NotNull @Schema(description = "방 ID") String roomId,
        @NotNull @Schema(description = "이벤트가 발생한 시각") Instant at,
        @NotNull @Valid @Schema VoiceCloneStatusData data)
        implements AiEvent {}
