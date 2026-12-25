package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record UpdateMessageRequest(
        @NotNull @Schema(description = "새 본문", example = "10시에 모여요 <@u_2>") String text) {}
