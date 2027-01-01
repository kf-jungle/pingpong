package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Map;

record UtteranceFinalizedData(
        @NotBlank @Size(max = 100) @Schema(description = "발화 ID. 자막과 품질 기록의 값과 같다")
                String utteranceId,
        @NotBlank @Schema(description = "말한 참여자 ID") String participantId,
        @NotNull @Schema(description = "말하기 시작한 시각. 이때 동의한 사람의 말만 보관한다") Instant startedAt,
        @NotNull @Schema(description = "말한 언어") Lang sourceLang,
        @NotBlank @Size(max = 2000) @Schema(description = "받아쓴 원문") String sourceText,
        @NotEmpty @Schema(description = "통역한 언어별 번역문. 번역에 실패한 언어는 없음")
                Map<Lang, @NotBlank @Size(max = 4000) String> translations,
        @NotEmpty @Schema(description = "통역을 들은 참여자 ID별 언어. 번역에 실패한 언어를 듣는 사람은 없음")
                Map<@NotBlank String, @NotNull Lang> listeners) {}
