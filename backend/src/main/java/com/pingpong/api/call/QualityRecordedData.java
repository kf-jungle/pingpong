package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

@Schema(
        description =
                "발화 하나를 수신 언어 하나로 통역한 결과. 수신 언어가 여러 개면 언어마다 따로 보내고, 같은 언어의 청자가 여럿이면 가장 먼저 "
                        + "소리를 내보낸 청자의 값을 보낸다")
record QualityRecordedData(
        @NotNull @Schema(description = "발화 ID (검토 중)") String utteranceId,
        @NotNull @Schema(description = "말한 언어 (제안)") Lang sourceLang,
        @NotNull @Schema(description = "통역한 언어 (제안)") Lang targetLang,
        @NotNull @Schema(description = "실제 말끝에 해당하는 마지막 음성 프레임의 추정 시각 (검토 중)")
                Instant speechEndedAt,
        @NotNull @Schema(description = "발화 종료를 판정한 시각 (검토 중)") Instant endpointDetectedAt,
        @NotNull @Valid @Schema(description = "단계별 처리 시간(밀리초) (제안)") StageDurations stageMs,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description =
                                "말끝 추정 시각부터 워커가 첫 소리를 내보낸 때까지(밀리초). 내보내지 않았으면 `null`. `interpreted`면 필수. 청자 기기까지의 전송과 재생은 "
                                        + "빠져 있다 (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                Integer totalMs,
        @NotNull
                @Schema(
                        description =
                                "청자가 들은 것. `interpreted`(통역음), `original`(늦게 대신 들려준 원음), `live`(실시간 원음), "
                                        + "`skipped`(내보내지 않음) (제안)")
                InterpretationResult result,
        @Nullable
                @Schema(
                        description = "실패한 단계. `stt`, `translation`, `tts`. 모두 성공하면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                ModelStage failedStage,
        @Nullable
                @PositiveOrZero
                @Schema(description = "인식에 보낸 소리 길이(밀리초). 말 앞뒤의 조용한 구간도 들어 있다. 이전 워커는 보내지 않는다 (제안)")
                Integer audioMs,
        @Nullable
                @Schema(
                        description =
                                "내보낸 통역음의 목소리. `clone`(복제), `default`(기본). 통역음을 내보내지 않았으면 `null`. 이전 워커는 보내지 않는다 (제안)")
                SpokenVoice voice) {
    /** 통역음을 내보냈는데 시간이 빠지면 건수만 늘고 지연에는 드러나지 않는다. */
    @JsonIgnore
    @AssertTrue
    boolean isTotalMsPresentWhenInterpreted() {
        return result != InterpretationResult.INTERPRETED || totalMs != null;
    }
}
