package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record IssueLiveKitTokenResponse(
        @NotNull @Schema(description = "새 LiveKit 연결 토큰", example = "<livekit_token>")
                String livekitToken) {}
