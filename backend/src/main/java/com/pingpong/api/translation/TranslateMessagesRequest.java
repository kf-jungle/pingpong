package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

record TranslateMessagesRequest(
        @NotNull
                @Size(min = 1, max = TranslateMessagesRequest.MAX_MESSAGES)
                @Schema(description = "번역할 메시지 ID. 한 번에 20개까지")
                List<@NotNull @Pattern(regexp = "[A-Za-z0-9_-]{1,64}") String> messageIds,
        @NotNull @Schema(description = "번역할 언어") Lang lang) {

    /** 한 화면에 보이는 글을 한두 번에 담는 수. 바꾸면 웹의 묶음 크기도 함께 바꾼다. */
    static final int MAX_MESSAGES = 20;
}
