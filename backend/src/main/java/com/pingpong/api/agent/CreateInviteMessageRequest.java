package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateInviteMessageRequest(@NotNull @Schema(description = "문구를 만들 언어 (제안)") Lang lang) {}
