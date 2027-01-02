package com.pingpong.api.auth;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record SignupRequest(
        @NotNull
                @Schema(
                        description = "가입 대기 확인에서 받은 ID. 화면에 보여 준 이메일과 다른 이메일로 가입되는 것을 막는다",
                        example = "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58")
                String signupId,
        @NotNull
                @Schema(
                        description = "비밀번호. 10~64자, 흔한 비밀번호는 쓸 수 없다",
                        example = "<비밀번호>",
                        format = "password")
                String password,
        @NotNull @Schema(description = "닉네임. 식별번호는 서버가 정한다", example = "민수") String nickname,
        @NotNull @Schema(description = "발화 언어") Lang speakLang,
        @NotNull @Schema(description = "수신 언어") Lang listenLang,
        @NotNull @Schema(description = "이용약관 동의 (필수)") Boolean termsAccepted,
        @NotNull @Schema(description = "통화 중 음성 사용과 실시간 AI 통역 처리 동의 (필수)") Boolean aiProcessing,
        @Schema(description = "통화 중 목소리 등록, 계정 보관과 이후 통화 사용 동의 (선택)")
                @tools.jackson.databind.annotation.JsonDeserialize(
                        using = com.pingpong.api.voice.VoiceInput.Flag.class)
                Boolean autoVoice,
        @NotNull @Schema(description = "사용자가 본 안내 버전", example = "account-email-v3")
                String noticeVersion)
        implements SignupForm {
    // 요청 객체가 로그에 찍혀도 비밀번호가 남지 않게 한다.
    @Override
    public String toString() {
        return "SignupRequest[signupId=" + signupId + "]";
    }
}
