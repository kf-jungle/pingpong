package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;

record JoinServerRequest(
        @Nullable @Schema(description = "읽고 동의한 규칙의 번호. 규칙이 없는 서버는 생략한다", example = "2")
                Integer rulesVersion) {}
