package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

@Schema(description = "입장 요청. 방 생성, 초대 입장, 음성 채널 입장, 1:1 통화 발신·수락이 함께 쓴다.")
public record JoinRoomRequest(
        @NotNull @Schema(description = "발화 언어. `ko`, `en`, `ja`, `zh`") Lang speakLang,
        @NotNull @Schema(description = "수신 언어. `ko`, `en`, `ja`, `zh`") Lang listenLang,
        @NotNull @Valid @Schema(description = "동의 항목") Consents consents,
        @Schema(description = "등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용", example = "vs_123")
                String voiceSampleId) {
    public JoinRoomRequest {
        voiceSampleId = Consents.allowedSampleId(consents, voiceSampleId);
    }
}
