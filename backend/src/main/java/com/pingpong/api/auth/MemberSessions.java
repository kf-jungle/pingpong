package com.pingpong.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.UUID;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.session.security.web.authentication.SpringSessionRememberMeServices;
import org.springframework.stereotype.Component;

/** 회원 세션을 만들고 주기적으로 세션 ID 를 바꾼다. */
@Component
public class MemberSessions {
    static final String LOGIN_REF = "login_ref";
    private static final String ID_CHANGED_AT = "id_changed_at";
    private static final Duration ID_LIFETIME = Duration.ofDays(1);

    private final SecurityContextRepository contexts;

    MemberSessions(SecurityContextRepository contexts) {
        this.contexts = contexts;
    }

    /** 응답을 보내기 전에 불러야 한다. 쿠키는 응답이 나갈 때 함께 쓰인다. */
    void signIn(String userId, HttpServletRequest request, HttpServletResponse response) {
        var session = request.getSession();
        session.removeAttribute(CurrentUser.GUEST_ID);
        session.setAttribute(LOGIN_REF, UUID.randomUUID().toString());
        // 로그인 전에 알려졌을 수 있는 세션 ID 로 회원이 되지 않게 한다.
        changeId(request);
        var member =
                UsernamePasswordAuthenticationToken.authenticated(
                        userId, null, AuthorityUtils.createAuthorityList("ROLE_USER"));
        contexts.saveContext(new SecurityContextImpl(member), request, response);
    }

    /** 새어 나간 쿠키를 오래 쓸 수 없게 한다. 바꾼 뒤에는 이전 ID 로 보낸 요청이 거절된다. */
    public void renewDaily(HttpServletRequest request) {
        var changedAt = (Long) request.getSession().getAttribute(ID_CHANGED_AT);
        if (changedAt == null || System.currentTimeMillis() - changedAt >= ID_LIFETIME.toMillis()) {
            changeId(request);
        }
    }

    private static void changeId(HttpServletRequest request) {
        request.changeSessionId();
        request.getSession().setAttribute(ID_CHANGED_AT, System.currentTimeMillis());
        // 회원의 쿠키만 브라우저를 닫아도 남긴다. 실제 만료는 Redis 의 세션 시간이 정한다.
        request.setAttribute(SpringSessionRememberMeServices.REMEMBER_ME_LOGIN_ATTR, true);
    }
}
