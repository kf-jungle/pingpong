package com.pingpong.api.auth;

import com.pingpong.api.common.Lang;

/** Google 가입과 이메일 가입이 함께 받는 값. */
interface SignupForm {
    String signupId();

    String nickname();

    Lang speakLang();

    Lang listenLang();

    Boolean termsAccepted();

    Boolean aiProcessing();

    String noticeVersion();
}
