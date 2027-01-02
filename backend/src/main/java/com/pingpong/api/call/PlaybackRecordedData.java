package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

@Schema(
        description =
                "통역음 하나를 청자 한 명의 기기에서 처음과 끝까지 들은 때. 발화와 청자마다 한 건씩 보낸다. 시간은 모두 워커가 추정한 말끝을 0으로 둔 밀리초다")
record PlaybackRecordedData(
        @NotBlank @Size(max = 100) @Schema(description = "발화 ID. 품질 기록의 값과 같다") String utteranceId,
        @NotBlank
                @Size(max = 100)
                @Schema(description = "같은 통화 안에서 청자를 구분하는 값. 통화마다 새로 만드는 임의 값이며 참여자 ID가 아니다")
                String listenerRef,
        @NotNull @Schema(description = "말한 언어") Lang sourceLang,
        @NotNull @Schema(description = "통역한 언어") Lang targetLang,
        @NotNull
                @Schema(
                        description =
                                "`played`(소리가 남), `not_played`(답은 왔지만 소리가 나지 않음), `unmatched`(소리는 났지만 어느 말인지 "
                                        + "정할 수 없음), `unreported`(답이 없음)")
                PlaybackStatus status,
        @Nullable
                @Schema(
                        description =
                                "소리가 나지 않았거나 답이 없는 이유. `not_played`는 `blocked`(자동 재생 차단), `muted`(듣기 끔·음량 0), "
                                        + "`silent`(무음), `send_failed`(송출 실패·취소). `unreported`는 `unsupported`(옛 웹), "
                                        + "`timeout`(시간 초과), `disconnected`(연결 끊김), `closed`(통화 종료), `error`(그 밖의 오류). "
                                        + "`played`면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                PlaybackReason reason,
        @Nullable
                @Schema(
                        description = "화자 기기에서 말이 끝난 때. 워커에 닿기 전이라 보통 음수다. 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Integer deviceSpeechEndMs,
        @NotNull @PositiveOrZero @Schema(description = "워커가 말끝을 판정한 때") Integer endpointMs,
        @NotNull @PositiveOrZero @Schema(description = "워커가 통역음을 내보내기 시작한 때") Integer outputMs,
        @Nullable
                @Schema(
                        description =
                                "청자 기기의 출력 장치에서 첫 소리가 난 때. `played`일 때만 있고, `played`여도 출력 장치의 시각을 믿을 수 없으면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Integer firstSoundMs,
        @Nullable
                @Schema(
                        description =
                                "청자 기기에서 통역음이 끝까지 들린 때. 도중에 멈췄거나 끝을 가릴 수 없으면 `null`. 이전 워커는 보내지 않는다")
                Integer lastSoundMs,
        @Nullable
                @PositiveOrZero
                @Schema(
                        description = "화자 기기와 청자 기기의 시계를 워커에 맞출 때 생기는 최대 오차의 합(밀리초). 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Integer clockErrorMs,
        @NotNull @Schema(description = "너무 길어서 워커가 중간에 끊은 말이면 `true`. 말끝이 없어 지연을 계산하지 않는다")
                Boolean forcedEnd,
        @Nullable
                @Schema(
                        description = "청자의 화면이 가려져 있었는지. 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Boolean hidden,
        @Nullable
                @Size(max = 100)
                @Pattern(regexp = PRINTABLE)
                @Schema(
                        description = "청자의 운영체제와 브라우저 종류. 버전은 넣지 않는다. 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String client,
        @Nullable
                @Size(max = 100)
                @Pattern(regexp = PRINTABLE)
                @Schema(
                        description = "청자가 쓴 웹의 시작 스크립트 파일 이름. 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String webVersion,
        @Nullable
                @Size(max = 100)
                @Schema(
                        description = "워커 배포본의 식별값. 모르면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                String workerVersion) {
    /** 브라우저가 보낸 값이라 DB 에 저장할 수 없는 글자가 올 수 있다. 500 으로 돌려주면 워커가 함께 보낸 다른 기록까지 계속 재전송한다. */
    private static final String PRINTABLE = "\\p{Print}*";

    /** 이유가 빠지면 못 들은 것인지 재지 못한 것인지 나중에 가릴 수 없다. 들렸는데 이유가 있는 것도 모순이다. */
    @JsonIgnore
    @AssertTrue
    boolean isReasonConsistentWithStatus() {
        if (status == null || status == PlaybackStatus.UNMATCHED) return true;
        return (status == PlaybackStatus.PLAYED) == (reason == null);
    }

    /** 첫 소리를 정하지 못한 기록에 시각이 있으면 다른 말의 소리일 수 있다. */
    @JsonIgnore
    @AssertTrue
    boolean isFirstSoundMsOnlyWhenPlayed() {
        return status == PlaybackStatus.PLAYED || firstSoundMs == null;
    }

    @JsonIgnore
    @AssertTrue
    boolean isLastSoundMsAfterFirst() {
        return lastSoundMs == null || (firstSoundMs != null && lastSoundMs >= firstSoundMs);
    }
}
