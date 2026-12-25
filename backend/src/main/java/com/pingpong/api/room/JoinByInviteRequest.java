package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

record JoinByInviteRequest(
        @NotNull @Schema(description = "발화 언어. `ko`, `en`, `ja`, `zh`") Lang speakLang,
        @NotNull @Schema(description = "수신 언어. `ko`, `en`, `ja`, `zh`") Lang listenLang,
        @NotNull @Valid @Schema(description = "동의 항목") Consents consents,
        @Schema(description = "등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용", example = "vs_456")
                String voiceSampleId,
        @NotNull @Schema(description = "방에서 사용할 닉네임", example = "Emma") String nickname,
        @Schema(description = "듣기만 입장. 생략하면 발화 모드") Boolean listenOnly) {
    public void validateConsents() {
        consents.validateFor(Boolean.TRUE.equals(listenOnly));
    }

    public JoinByInviteRequest {
        voiceSampleId = Consents.allowedSampleId(consents, voiceSampleId);
    }
}
