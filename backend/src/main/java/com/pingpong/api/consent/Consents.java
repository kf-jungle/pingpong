package com.pingpong.api.consent;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "세 항목을 모두 전송한다. 입장에 필요한 동의는 ai_processing뿐이다.")
public record Consents(
        @NotNull @Schema(description = "통화 중 음성 사용과 실시간 AI 통역 처리 동의 (필수)") Boolean aiProcessing,
        @NotNull @Schema(description = "개인 목소리 샘플 등록·복제 동의 (선택). 거절하면 기본 음성 사용")
                Boolean voiceSample,
        @NotNull @Schema(description = "대화 기록 저장 동의 (선택)") Boolean transcript) {
    public void requireAiProcessing() {
        if (!Boolean.TRUE.equals(aiProcessing)) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
    }

    public static String allowedSampleId(Consents consents, String sampleId) {
        return consents != null && Boolean.TRUE.equals(consents.voiceSample()) ? sampleId : null;
    }
}
