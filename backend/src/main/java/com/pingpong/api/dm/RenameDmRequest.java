package com.pingpong.api.dm;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import org.jspecify.annotations.Nullable;

/** null은 이름을 지우라는 뜻이다. 필드를 빠뜨린 요청이 이름을 지우지 않게 반드시 보내도록 한다. */
record RenameDmRequest(
        @Nullable
                @JsonProperty(required = true)
                @Schema(
                        description = "그룹 이름. 1~26자. `null`이면 이름을 지움",
                        example = "평일 스쿼드",
                        requiredMode = RequiredMode.REQUIRED)
                String name) {}
