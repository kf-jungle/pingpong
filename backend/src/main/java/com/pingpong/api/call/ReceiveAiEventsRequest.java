package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record ReceiveAiEventsRequest(
        @NotNull @Schema(description = "보낼 이벤트 목록") List<@NotNull @Valid AiEvent> events) {}
