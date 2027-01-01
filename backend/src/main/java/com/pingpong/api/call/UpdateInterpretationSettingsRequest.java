package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import org.jspecify.annotations.Nullable;

/** 생략한 필드는 그대로 둔다. */
public record UpdateInterpretationSettingsRequest(
        @Nullable @Schema(description = "발화 언어") Lang speakLang,
        @Nullable @Schema(description = "수신 언어") Lang listenLang,
        @Nullable @Schema(description = "통역 사용 여부") Boolean interpretationOn) {
    @JsonIgnore
    @AssertTrue
    boolean isAnyFieldPresent() {
        return speakLang != null || listenLang != null || interpretationOn != null;
    }
}
