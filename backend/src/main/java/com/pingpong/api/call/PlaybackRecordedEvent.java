package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(description = "청자 기기에서 통역음이 처음과 끝까지 들린 때의 기록. 같은 `event_id`는 한 번만 저장한다")
record PlaybackRecordedEvent(
        @NotNull @Schema(description = "이벤트 ID. 재전송할 때도 같은 값 사용") String eventId,
        @NotNull @Schema(description = "방 ID") String roomId,
        @NotNull @Schema(description = "워커가 통역음을 내보내기 시작한 시각") Instant at,
        @NotNull @Valid @Schema PlaybackRecordedData data)
        implements AiEvent {}
