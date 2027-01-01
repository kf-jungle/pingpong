package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Duration;
import java.util.HashMap;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.security.web.authentication.SpringSessionRememberMeServices;
import org.springframework.stereotype.Component;

/** 회원 세션을 만들고 주기적으로 세션 ID 를 바꾼다. */
@Component
public class MemberSessions {
    static final String LOGIN_REF = "login_ref";
    private static final String LOGIN_VERSION = "login_version";
    private static final String ID_CHANGED_AT = "id_changed_at";
    private static final Duration ID_LIFETIME = Duration.ofDays(1);

    private final SecurityContextRepository contexts;
    private final SessionRepository<?> stored;
    private final MemberAccounts accounts;
    private final ApplicationEventPublisher events;

    MemberSessions(
            SecurityContextRepository contexts,
            SessionRepository<?> stored,
            MemberAccounts accounts,
            ApplicationEventPublisher events) {
        this.events = events;
        this.contexts = contexts;
        this.stored = stored;
        this.accounts = accounts;
    }

    /** 로그인한 뒤 다른 기기에서 비밀번호를 바꿨으면 false. 번호가 없는 세션은 비밀번호 기능이 생기기 전의 로그인이다. */
    static boolean current(MemberAccounts accounts, String userId, HttpSession session) {
        var version = (Integer) session.getAttribute(LOGIN_VERSION);
        return accounts.isCurrentLogin(
                userId, version == null ? 0 : version, CurrentUser.sessionRef(session));
    }

    /** 이미 연결한 개인 소켓에서도 HTTP 요청과 같은 로그인 만료 기준을 적용한다. */
    public boolean current(String userId, Session session) {
        Integer version = session.getAttribute(LOGIN_VERSION);
        return accounts.isCurrentLogin(
                userId,
                version == null ? 0 : version,
                CurrentUser.sessionRef(session.getId(), session.getAttribute(LOGIN_REF)));
    }

    /** 요청을 받은 뒤 로그아웃하거나 로그인하거나 비밀번호가 바뀌었으면 거절한다. 잠금을 기다린 뒤에는 다시 불러 확인한다. */
    public CurrentUser live(HttpServletRequest request) {
        var user = CurrentUser.of(request);
        var session = request.getSession();
        boolean member = user.type() == CurrentUser.Type.MEMBER;
        if (ended(session) || (member && !current(accounts, user.userId(), session))) {
            throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        }
        return user;
    }

    boolean ended(HttpSession session) {
        // 이 요청이 만든 세션은 응답을 보낼 때 저장된다. 다른 요청이 끝낼 수도 없다.
        return !session.isNew() && stored.findById(session.getId()) == null;
    }

    /**
     * 담긴 값은 그대로 두고 세션을 새로 만든다. 그사이 로그아웃했으면 로그인을 되살리지 않도록 빈 세션으로 시작한다.
     *
     * <p>changeSessionId 는 응답을 보낼 때에야 저장소에 반영된다. 그사이 이전 세션으로 방에 들어갈 수 있어 바로 지운다.
     */
    HttpSession replace(HttpServletRequest request) {
        var old = request.getSession();
        if (ended(old)) {
            old.invalidate();
            return request.getSession();
        }
        var values = new HashMap<String, Object>();
        old.getAttributeNames()
                .asIterator()
                .forEachRemaining(name -> values.put(name, old.getAttribute(name)));
        int timeout = old.getMaxInactiveInterval();
        old.invalidate();
        var session = request.getSession();
        values.forEach(session::setAttribute);
        session.setMaxInactiveInterval(timeout);
        return session;
    }

    void signIn(String userId, HttpServletRequest request, HttpServletResponse response) {
        signIn(userId, accounts.loginVersion(userId), request, response);
    }

    /** 응답을 보내기 전에 불러야 한다. 쿠키는 응답이 나갈 때 함께 쓰인다. */
    void signIn(
            String userId,
            int loginVersion,
            HttpServletRequest request,
            HttpServletResponse response) {
        // 로그인 전에 알려졌을 수 있는 세션 ID 로 회원이 되지 않게 한다.
        var session = replace(request);
        session.removeAttribute(CurrentUser.GUEST_ID);
        // 다른 탭에 남은 가입 화면이 지금 로그인한 계정을 바꾸지 못하게 한다.
        session.removeAttribute(PendingSignup.KEY);
        session.setAttribute(LOGIN_REF, UUID.randomUUID().toString());
        session.setAttribute(LOGIN_VERSION, loginVersion);
        noteNewId(request);
        var member =
                UsernamePasswordAuthenticationToken.authenticated(
                        userId, null, AuthorityUtils.createAuthorityList("ROLE_USER"));
        contexts.saveContext(new SecurityContextImpl(member), request, response);
    }

    /** 새어 나간 쿠키를 오래 쓸 수 없게 한다. 바꾼 뒤에는 이전 ID 로 보낸 요청이 거절된다. */
    public void renewDaily(HttpServletRequest request) {
        var changedAt = (Long) request.getSession().getAttribute(ID_CHANGED_AT);
        if (changedAt == null || System.currentTimeMillis() - changedAt >= ID_LIFETIME.toMillis()) {
            String previous = request.getSession().getId();
            String next = request.changeSessionId();
            noteNewId(request);
            // 같은 로그인에서 ID만 바뀐 경우다. 로그인·로그아웃이나 세션 교체에는 알리지 않는다.
            events.publishEvent(
                    new DailyRenewal(request.getUserPrincipal().getName(), previous, next));
        }
    }

    public record DailyRenewal(String user, String previous, String next) {
        @Override
        public String toString() {
            return "DailyRenewal";
        }
    }

    private static void noteNewId(HttpServletRequest request) {
        request.getSession().setAttribute(ID_CHANGED_AT, System.currentTimeMillis());
        // 회원의 쿠키만 브라우저를 닫아도 남긴다. 실제 만료는 Redis 의 세션 시간이 정한다.
        request.setAttribute(SpringSessionRememberMeServices.REMEMBER_ME_LOGIN_ATTR, true);
    }
}
