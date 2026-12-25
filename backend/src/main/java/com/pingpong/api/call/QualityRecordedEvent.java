package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(description = "품질 기록. 같은 `event_id`는 한 번만 저장한다")
record QualityRecordedEvent(
        @NotNull @Schema(description = "이벤트 ID. 재전송할 때도 같은 값 사용") String eventId,
        @NotNull @Schema(description = "방 ID") String roomId,
        @NotNull @Schema(description = "이벤트가 발생한 시각") Instant at,
        @NotNull @Valid @Schema QualityRecordedData data)
        implements AiEvent {}
