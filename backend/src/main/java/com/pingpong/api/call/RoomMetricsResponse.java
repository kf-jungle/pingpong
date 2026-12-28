package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record RoomMetricsResponse(
        @NotNull @Schema(description = "통역 방향별 결과. 기록이 없으면 빈 배열 (제안)") List<Direction> directions) {

    @Schema(name = "RoomMetricsDirection")
    record Direction(
            @NotNull @Schema(description = "말한 언어 (제안)") Lang sourceLang,
            @NotNull @Schema(description = "통역한 언어 (제안)") Lang targetLang,
            @NotNull @Schema(description = "지연 계산에 사용한 발화 수 (제안)", example = "18")
                    Integer utteranceCount,
            @NotNull @Schema(description = "통역음을 내보낸 발화 수 (제안)", example = "18")
                    Integer interpreted,
            @NotNull @Schema(description = "늦게 원음을 대신 들려준 발화 수 (제안)", example = "1")
                    Integer original,
            @NotNull @Schema(description = "청자가 실시간 원음으로 들은 발화 수 (제안)", example = "0") Integer live,
            @NotNull @Schema(description = "아무 소리도 내보내지 않은 발화 수 (제안)", example = "1")
                    Integer skipped,
            @Nullable
                    @Schema(
                            description =
                                    "말끝부터 워커가 통역음을 내보낸 때까지의 중앙값(P50, 밀리초). 측정한 발화가 없으면 `null` (제안)",
                            example = "1142",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer workerLatencyP50Ms,
            @Nullable
                    @Schema(
                            description =
                                    "말끝부터 워커가 통역음을 내보낸 때까지의 95번째 백분위수(P95, 밀리초). 측정한 발화가 없으면 `null` (제안)",
                            example = "1730",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer workerLatencyP95Ms) {}
}
