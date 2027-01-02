package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;

record ServerBansResponse(@NotNull String serverId, @NotNull List<Item> items) {
    record Item(
            @NotNull String userId,
            @NotNull String nickname,
            @NotNull String tag,
            @NotNull Instant bannedAt,
            @Schema(description = "현재 요청자가 이 멤버의 차단을 해제할 수 있음") boolean canUnban) {}
}
