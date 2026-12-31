package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record CreateInviteMessageRequest(
        @NotNull @Schema(description = "문구를 만들 언어") Lang lang,
        @NotNull @Schema(description = "말투. `friendly`는 친한 친구에게, `plain`은 처음 만난 사람에게도 무난하게")
                InviteTone tone) {}
