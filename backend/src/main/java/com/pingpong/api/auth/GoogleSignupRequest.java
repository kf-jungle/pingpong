package com.pingpong.api.auth;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record GoogleSignupRequest(
        @NotNull @Schema(description = "닉네임. 식별번호는 서버가 정한다", example = "민수") String nickname,
        @NotNull @Schema(description = "발화 언어") Lang speakLang,
        @NotNull @Schema(description = "수신 언어") Lang listenLang,
        @NotNull @Schema(description = "이용약관 동의 (필수)") Boolean termsAccepted,
        @NotNull @Schema(description = "통화 중 음성 사용과 실시간 AI 통역 처리 동의 (필수)") Boolean aiProcessing,
        @NotNull @Schema(description = "사용자가 본 안내 버전", example = "account-v1")
                String noticeVersion) {}
