package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import java.io.Serializable;
import java.time.Duration;

/** Google 인증은 마쳤지만 아직 회원이 아닌 사람. 가입을 마칠 때까지 세션에만 둔다. */
record PendingSignup(String sub, String email, long expiresAt) implements Serializable {
    static final String KEY = "google_signup";
    static final Duration LIFETIME = Duration.ofMinutes(30);

    static void save(HttpServletRequest request, String sub, String email) {
        long expiresAt = System.currentTimeMillis() + LIFETIME.toMillis();
        request.getSession().setAttribute(KEY, new PendingSignup(sub, email, expiresAt));
    }

    static PendingSignup of(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session != null
                && session.getAttribute(KEY) instanceof PendingSignup pending
                && System.currentTimeMillis() < pending.expiresAt()) {
            return pending;
        }
        throw new ApiException(ErrorCode.LOGIN_FAILED);
    }
}
