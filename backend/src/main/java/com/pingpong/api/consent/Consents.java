package com.pingpong.api.consent;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "동의 항목.")
public record Consents(
        @NotNull @Schema(description = "AI 음성 처리 동의. 발화 시 필수") Boolean aiProcessing,
        @NotNull @Schema(description = "통화에 내 목소리 사용 동의. 발화 시 필수") Boolean voiceUse,
        @NotNull @Schema(description = "목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장")
                Boolean voiceSample,
        @NotNull @Schema(description = "대화 기록 저장 동의") Boolean transcript) {
    public void validateFor(boolean listenOnly) {
        if (listenOnly) {
            if (aiProcessing || voiceUse || voiceSample) {
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            }
        } else if (!aiProcessing || !voiceUse) {
            throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        }
    }

    // 이전에 등록한 샘플 ID가 남아 있어도 이번 입장의 선택을 우선한다.
    public static String allowedSampleId(Consents consents, String sampleId) {
        return consents != null && Boolean.TRUE.equals(consents.voiceSample()) ? sampleId : null;
    }
}
