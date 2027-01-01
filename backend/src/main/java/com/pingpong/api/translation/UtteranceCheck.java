package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;

/** 화자에게만 보내는 통역 확인 내용. {@code utterance.reported} 의 {@code data} 다. */
public record UtteranceCheck(
        @NotNull @Schema(description = "발화 ID", example = "u_9") String utteranceId,
        @NotNull @Schema(description = "확인을 요청한 사람이 들은 언어") Lang lang,
        @NotNull @Schema(description = "화자가 말한 언어. 역번역과 뜻 후보도 이 언어다") Lang sourceLang,
        @NotNull @Schema(description = "받아쓴 원문", example = "쟤 개피야") String sourceText,
        @NotNull @Schema(description = "들려준 번역문을 화자의 언어로 되돌린 글", example = "쟤는 개의 피야")
                String backTranslation,
        @NotNull @Schema(description = "이 시각이 지나면 화면에서 지운다. 통역이 끝나고 30분 뒤다") Instant expiresAt,
        @NotNull @Schema(description = "잘못 전달됐을 수 있는 게임 은어. 보통 말뿐이면 빈 배열") List<Term> terms) {

    public record Term(
            @NotNull @Schema(description = "원문에 있는 표현", example = "개피") String sourceText,
            @NotNull @Schema(description = "뜻 후보. 1~3개") List<String> meanings) {}
}
