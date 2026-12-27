package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.common.Lang;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

record JoinByInviteRequest(
        @NotNull @Schema(description = "발화 언어. `ko`, `en`, `ja`, `zh`") Lang speakLang,
        @NotNull @Schema(description = "수신 언어. `ko`, `en`, `ja`, `zh`") Lang listenLang,
        @NotNull @Valid @Schema(description = "동의 항목") Consents consents,
        @Schema(description = "등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용", example = "vs_456")
                String voiceSampleId,
        @NotNull @Schema(description = "방에서 사용할 닉네임", example = "Emma") String nickname,
        @Pattern(regexp = EntryRequest.UUID_V4)
                @Schema(description = "응답 유실 시 같은 요청에 재사용할 UUID v4. 생략하면 복구하지 않는다.")
                @Nullable String requestId,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(description = "입장 시 표시한 안내 버전", example = PartyRoomService.NOTICE_VERSION)
                @Nullable String noticeVersion,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(description = "입장 약관 동의 여부. 생략하면 미확인으로 기록")
                @Nullable Boolean termsAccepted) {
    public JoinByInviteRequest {
        voiceSampleId = Consents.allowedSampleId(consents, voiceSampleId);
    }

    JoinByInviteRequest(
            Lang speakLang,
            Lang listenLang,
            Consents consents,
            String voiceSampleId,
            String nickname) {
        this(speakLang, listenLang, consents, voiceSampleId, nickname, null, null, null);
    }
}
