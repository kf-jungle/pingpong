package com.pingpong.api.report;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

record ServerReportsResponse(
        @NotNull String serverId,
        @NotNull List<Item> items,
        @Nullable @Schema(description = "다음 페이지 조회용 마지막 신고 ID. 마지막 페이지는 null") String nextBefore) {

    record Item(
            @NotNull String reportId,
            @NotNull @Schema(allowableValues = {"USER", "MESSAGE"}) String targetType,
            @NotNull Instant createdAt,
            @NotNull List<String> reasonCodes) {}
}
