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
                    Integer workerLatencyP95Ms,
            @Nullable
                    @Schema(
                            description = "듣는 사람의 기기에서 잰 결과. 통역음을 내보낸 기록이 없으면 `null` (제안)",
                            requiredMode = RequiredMode.REQUIRED)
                    Playback playback) {}

    /** 발화와 듣는 사람마다 한 번씩 센다. 어느 한 칸에만 들어간다. */
    @Schema(name = "RoomMetricsPlayback")
    record Playback(
            @NotNull @Schema(description = "첫 통역음까지의 시간을 잰 횟수 (제안)", example = "34")
                    Integer measuredCount,
            @Nullable
                    @Schema(
                            description =
                                    "말이 끝난 때부터 첫 통역음이 들린 때까지의 중앙값(P50, 밀리초). 잰 기록이 없으면 `null` (제안)",
                            example = "980",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer firstSoundP50Ms,
            @Nullable
                    @Schema(
                            description = "같은 시간의 95번째 백분위수(P95, 밀리초). 잰 기록이 없으면 `null` (제안)",
                            example = "1420",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer firstSoundP95Ms,
            @NotNull
                    @Schema(
                            description =
                                    "`first_sound_p95_ms`를 믿을 수 있는지. 잰 횟수가 20보다 적거나 재지 못한 말이 5%를 넘으면 `false` (제안)")
                    Boolean firstSoundP95Confirmed,
            @NotNull @Schema(description = "통역음이 끝까지 들린 시간을 잰 횟수 (제안)", example = "33")
                    Integer completedCount,
            @Nullable
                    @Schema(
                            description =
                                    "말이 끝난 때부터 통역음이 끝까지 들린 때까지의 중앙값(P50, 밀리초). 잰 기록이 없으면 `null` (제안)",
                            example = "2310",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer completedP50Ms,
            @Nullable
                    @Schema(
                            description = "같은 시간의 95번째 백분위수(P95, 밀리초). 잰 기록이 없으면 `null` (제안)",
                            example = "3900",
                            requiredMode = RequiredMode.REQUIRED)
                    Integer completedP95Ms,
            @NotNull @Schema(description = "`completed_p95_ms`를 믿을 수 있는지. 기준은 첫 통역음과 같음 (제안)")
                    Boolean completedP95Confirmed,
            @NotNull
                    @Schema(
                            description = "기기에서 소리가 나지 않음(듣기 끔, 자동 재생 차단, 도중에 취소 등) (제안)",
                            example = "1")
                    Integer notPlayed,
            @NotNull @Schema(description = "기기가 답하지 않음 (제안)", example = "1") Integer unreported,
            @NotNull @Schema(description = "기기 시계의 오차가 커서 계산하지 않음 (제안)", example = "0")
                    Integer clockUnsynced,
            @NotNull @Schema(description = "앞말과 이어져 어느 말의 소리인지 정할 수 없음 (제안)", example = "2")
                    Integer unmatched,
            @NotNull @Schema(description = "말한 사람의 기기에서 말이 끝난 때를 모름 (제안)", example = "0")
                    Integer speechEndUnknown,
            @NotNull @Schema(description = "너무 길어 중간에 나눠 통역한 말 (제안)", example = "0")
                    Integer forcedEnd) {}
}
