package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

@Schema(description = "번역을 마친 발화의 글. 통역 확인 요청에 쓰려고 Redis 에 최대 30분 보관한다")
record UtteranceFinalizedEvent(
        @NotNull @Schema(description = "이벤트 ID. 재전송할 때도 같은 값 사용") String eventId,
        @NotNull @Schema(description = "방 ID") String roomId,
        @NotNull @Schema(description = "번역이 끝난 시각. 보관 시간은 이때부터 센다") Instant at,
        @NotNull @Valid @Schema UtteranceFinalizedData data)
        implements AiEvent {}
