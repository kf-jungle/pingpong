package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateInviteMessageResponse(
        @NotNull @Schema(description = "문구의 언어") Lang lang,
        @NotNull
                @Schema(
                        description = "한 줄 초대 문구. 초대 링크는 들어 있지 않다.",
                        example = "Join our Erangel squad!")
                String text) {}
