package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.io.Serializable;
import java.time.Duration;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Google 이나 이메일 인증은 마쳤지만 아직 회원이 아닌 사람. 가입을 마칠 때까지 세션에만 둔다.
 *
 * @param id 가입 시도마다 다른 값. 두 탭에서 다른 계정으로 가입할 때 화면에 보인 계정인지 확인한다
 * @param sub Google 계정 ID. 이메일로 가입하는 중이면 null
 */
record PendingSignup(String id, @Nullable String sub, String email, long expiresAt)
        implements Serializable {
    static final String KEY = "google_signup";
    static final Duration LIFETIME = Duration.ofMinutes(30);

    static void save(HttpSession session, @Nullable String sub, String email) {
        long expiresAt = System.currentTimeMillis() + LIFETIME.toMillis();
        session.setAttribute(
                KEY, new PendingSignup(UUID.randomUUID().toString(), sub, email, expiresAt));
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
