package com.pingpong.api.glossary;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

record GlossarySetsResponse(
        @NotNull @Schema(description = "내 용어집과 내가 속한 서버의 용어집. 최근에 저장한 것이 먼저 온다")
                List<GlossarySetResponse> items,
        @NotNull @Schema(description = "내가 용어집을 저장할 수 있는 서버") List<SetServer> saveTo) {

    record GlossarySetResponse(
            @NotNull @Schema(description = "용어집 ID", example = "gs_1") String glossarySetId,
            @NotNull @Schema(example = "우리 팀 콜") String name,
            @Nullable
                    @Schema(
                            description = "이 용어집을 함께 쓰는 서버. 내 것이면 `null`",
                            requiredMode = RequiredMode.REQUIRED)
                    SetServer server,
            @Nullable
                    @Schema(
                            description = "용어를 쓰는 게임. 모든 게임에서 쓰는 용어만 있으면 `null`",
                            example = "pubg",
                            requiredMode = RequiredMode.REQUIRED)
                    String game,
            @Schema(description = "들어 있는 용어 수", example = "12") int termCount,
            @NotNull @Schema(description = "저장한 시각") Instant createdAt,
            @Schema(description = "내가 지울 수 있는지") boolean canDelete) {}

    record SetServer(
            @NotNull @Schema(example = "s_1") String serverId,
            @NotNull @Schema(example = "우리 클랜") String name) {}
}
