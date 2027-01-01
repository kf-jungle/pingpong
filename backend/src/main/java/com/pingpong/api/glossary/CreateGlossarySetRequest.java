package com.pingpong.api.glossary;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

record CreateGlossarySetRequest(
        @NotNull @Schema(description = "용어집 이름. 앞뒤 공백을 뺀 1~40자", example = "우리 팀 콜") String name,
        @NotNull @Schema(description = "용어를 가져올 방. 지금 참여 중이어야 한다", example = "r_1") String roomId,
        @Nullable @Schema(description = "함께 쓸 서버. 생략하면 내 용어집이 된다", example = "s_1")
                String serverId) {}
