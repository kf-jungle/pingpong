package com.pingpong.api.auth;

import com.pingpong.api.auth.AccountMail.Mail;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.profile.MemberAccounts.PasswordLogin;
import com.pingpong.api.profile.MyProfileResponse;
import com.pingpong.api.room.MemberRooms;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** 이메일 인증번호와 비밀번호로 가입, 로그인, 비밀번호 찾기와 변경을 처리한다. */
@Service
public class EmailLogin {
    private static final Duration HOUR = Duration.ofHours(1);
    private static final int FAILURES_PER_IP = 100;
    private static final String CODE_OWNER = "email_code_owner";

    private final MemberAccounts accounts;
    private final MemberSessions sessions;
    private final MemberRooms rooms;
    private final Passwords passwords;
    private final EmailCodes codes;
    private final LoginFailures failures;
    private final RequestLimits limits;
    private final AccountMail mail;
    private final URI loginScreen;
    private final URI passwordScreen;

    EmailLogin(
            MemberAccounts accounts,
            MemberSessions sessions,
            MemberRooms rooms,
            Passwords passwords,
            EmailCodes codes,
            LoginFailures failures,
            RequestLimits limits,
            AccountMail mail,
            @Value("${room.web-origin:https://ping-pong.tech}") URI webOrigin) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.rooms = rooms;
        this.passwords = passwords;
        this.codes = codes;
        this.failures = failures;
        this.limits = limits;
        this.mail = mail;
        this.loginScreen = webOrigin.resolve("/screens/login");
        this.passwordScreen = webOrigin.resolve("/screens/password");
    }

    /** 가입 여부와 관계없이 같은 일을 하고 같은 응답을 준다. 차이는 메일 내용에만 있다. */
    Instant sendCode(EmailCodePurpose purpose, String to, HttpServletRequest request) {
        var email = EmailAddress.normalize(to);
        mail.requireSender();
        var issued = codes.issue(purpose, email, () -> codeOwner(request), request.getRemoteAddr());
        boolean accepted =
                mail.send(
                        email,
                        () -> {
                            var account = accounts.findByEmail(email);
                            return purpose == EmailCodePurpose.SIGNUP
                                    ? signupMail(account, issued.code())
                                    : resetMail(account, issued.code());
                        });
        if (!accepted) throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        return issued.expiresAt();
    }

    /** 인증번호를 요청한 브라우저를 구분하는 값. 세션 ID 가 바뀌어도 그대로다. */
    private static String codeOwner(HttpServletRequest request) {
        var session = visitorSession(request);
        var owner = (String) session.getAttribute(CODE_OWNER);
        if (owner == null) {
            owner = UUID.randomUUID().toString();
            session.setAttribute(CODE_OWNER, owner);
        }
        return owner;
    }

    /** 시작만 하고 떠난 사람의 세션이 회원 세션만큼 남지 않게 한다. */
    private static HttpSession visitorSession(HttpServletRequest request) {
        boolean visitor = CurrentUser.existing(request).isEmpty();
        var session = request.getSession();
        if (visitor) session.setMaxInactiveInterval((int) PendingSignup.LIFETIME.toSeconds());
        return session;
    }

    private void useCode(
            EmailCodePurpose purpose, String email, String code, HttpServletRequest request) {
        var session = request.getSession(false);
        var owner = session == null ? null : (String) session.getAttribute(CODE_OWNER);
        if (owner == null || !codes.use(purpose, email, owner, code)) {
            throw new ApiException(ErrorCode.CODE_INVALID);
        }
    }

    /** 이메일 주인인지 확인하고 가입 대기를 시작한다. Google 인증을 마친 것과 같은 상태가 된다. */
    void verifySignup(String address, String code, HttpServletRequest request) {
        var email = EmailAddress.normalize(address);
        requireOutsideRoom(request);
        useCode(EmailCodePurpose.SIGNUP, email, code, request);
        var session = visitorSession(request);
        rooms.changeSession(
                CurrentUser.sessionRef(session),
                () -> {
                    PendingSignup.save(sessions.replace(request), null, email);
                    return true;
                });
    }

    /** 새 비밀번호의 규칙을 확인하고 저장할 값을 만든다. */
    String newPassword(String password, String email) {
        Passwords.check(password, email);
        return passwords.limited(() -> passwords.hash(password));
    }

    /** 가입하기 전에 누가 틀려 둔 횟수 때문에 새 회원이 잠기지 않게 한다. */
    void forgetFailures(String email) {
        failures.clear(email);
    }

    MyProfileResponse signIn(
            String address,
            String password,
            HttpServletRequest request,
            HttpServletResponse response) {
        var email = EmailAddress.normalize(address);
        requireOutsideRoom(request);
        var account = accounts.findByEmail(email);
        verify(email, account, password, request.getRemoteAddr());
        var member = account.orElseThrow();
        return rooms.changeSession(
                CurrentUser.sessionRef(request.getSession()),
                () -> {
                    // 비밀번호와 함께 읽은 번호로 로그인한다. 그사이 비밀번호가 바뀌었으면 다음 요청부터 거절된다.
                    sessions.signIn(member.userId(), member.loginVersion(), request, response);
                    return accounts.get(member.userId());
                });
    }

    /** 비밀번호 찾기. 누가 로그인해 있었는지 알 수 없으므로 모든 기기의 로그인과 방 참여를 끝낸다. */
    void reset(String address, String code, String newPassword, HttpServletRequest request) {
        var email = EmailAddress.normalize(address);
        Passwords.check(newPassword, email);
        record Checked(String userId, String hash) {}
        var checked =
                passwords.limited(() -> {
                    useCode(EmailCodePurpose.PASSWORD_RESET, email, code, request);
                    var member =
                            accounts.findByEmail(email)
                                    .filter(PasswordLogin::hasPassword)
                                    .orElseThrow(() -> new ApiException(ErrorCode.CODE_INVALID));
                    return new Checked(member.userId(), passwords.hash(newPassword));
                });
        rooms.leaveEverywhere(
                new CurrentUser(CurrentUser.Type.MEMBER, checked.userId(), null),
                () -> {
                    accounts.resetPassword(checked.userId(), checked.hash());
                    failures.clear(email);
                    return true;
                });
        mail.send(email, this::changedMail);
    }

    /** 설정에서 바꾸기. 방금 비밀번호를 확인한 이 기기만 남기고 다른 기기의 로그인과 방 참여를 끝낸다. */
    public void change(
            @Nullable String currentPassword, String newPassword, HttpServletRequest request) {
        var user = CurrentUser.of(request);
        var account =
                accounts.findPasswordLogin(user.userId())
                        .orElseThrow(() -> new ApiException(ErrorCode.LOGIN_REQUIRED));
        var email = account.email();
        // 지금 비밀번호를 틀렸는지 확인하느라 횟수를 세기 전에 새 비밀번호부터 거른다.
        Passwords.check(newPassword, email);
        // Google 로만 가입한 회원은 확인할 비밀번호가 없어 바로 처음 설정한다.
        if (account.hasPassword()) {
            if (currentPassword == null) throw new ApiException(ErrorCode.INVALID_REQUEST);
            verify(email, Optional.of(account), currentPassword, request.getRemoteAddr());
        }
        var hash = passwords.limited(() -> passwords.hash(newPassword));
        rooms.leaveOtherDevices(
                user,
                () -> {
                    // 기다리는 사이 비밀번호 찾기로 바뀌었으면 이전 비밀번호로 확인한 이 요청이 덮어쓰지 않는다.
                    if (!accounts.changePassword(account, hash, user.ownerSessionRef())) {
                        throw new ApiException(ErrorCode.LOGIN_FAILED);
                    }
                    failures.clear(email);
                    return true;
                });
        mail.send(email, this::changedMail);
    }

    /** 이메일이 없는지, 비밀번호가 틀렸는지, Google 로만 가입했는지를 구분하지 않고 같은 순서로 거절한다. */
    private void verify(String email, Optional<PasswordLogin> account, String password, String ip) {
        var ipKey = "login_failure:ip:" + ip;
        if (limits.reached(ipKey, FAILURES_PER_IP)) {
            throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        }
        var hash = account.map(PasswordLogin::passwordHash).orElse(null);
        int tries =
                passwords.limited(() -> {
                    int count = failures.count(email);
                    boolean allowed = count <= LoginFailures.LIMIT;
                    return allowed && passwords.matches(password, hash) ? 0 : count;
                });
        if (tries == 0) {
            failures.clear(email);
            return;
        }
        limits.count(ipKey, HOUR);
        throw new ApiException(
                tries >= LoginFailures.LIMIT
                        ? ErrorCode.PASSWORD_RESET_REQUIRED
                        : ErrorCode.LOGIN_FAILED);
    }

    /** 로그인하면 세션이 바뀌어 게스트로 들어간 방에 돌아갈 수 없다. 횟수를 세거나 인증번호를 쓰기 전에 막는다. */
    private void requireOutsideRoom(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session != null && rooms.activeHere(CurrentUser.sessionRef(session))) {
            throw new ApiException(ErrorCode.LEAVE_ROOM_FIRST);
        }
    }

    private Mail signupMail(Optional<PasswordLogin> account, String code) {
        if (account.isEmpty()) return codeMail("이메일 가입", code);
        return new Mail(
                "[PingPong] 이미 가입한 이메일입니다",
                """
                이 이메일로 가입하려는 요청이 있었지만 이미 가입한 계정이 있습니다.

                %s
                %s

                직접 요청하지 않았다면 이 메일을 무시해 주세요. 계정은 바뀌지 않았습니다.
                """
                        .formatted(
                                account.get().hasPassword()
                                        ? "이메일과 비밀번호로 로그인해 주세요. 비밀번호를 잊었다면 로그인 화면의 '비밀번호 찾기'를 이용해 주세요."
                                        : "로그인 화면에서 'Google로 계속하기'를 선택해 주세요.",
                                loginScreen));
    }

    private @Nullable Mail resetMail(Optional<PasswordLogin> account, String code) {
        // 가입하지 않은 사람에게는 메일을 보내지 않는다. 화면의 안내는 가입한 경우와 같다.
        if (account.isEmpty()) return null;
        if (account.get().hasPassword()) return codeMail("비밀번호 찾기", code);
        return new Mail(
                "[PingPong] Google로 로그인해 주세요",
                """
                비밀번호를 찾는 요청이 있었지만, 이 이메일은 Google로 가입해 비밀번호가 없습니다.

                로그인 화면에서 'Google로 계속하기'를 선택해 주세요.
                %s

                직접 요청하지 않았다면 이 메일을 무시해 주세요. 계정은 바뀌지 않았습니다.
                """
                        .formatted(loginScreen));
    }

    private static Mail codeMail(String purpose, String code) {
        return new Mail(
                "[PingPong] " + purpose + " 인증번호",
                """
                %s 인증번호입니다.

                %s

                10분 안에 PingPong 화면에 입력해 주세요. 다른 사람에게 알려 주지 마세요.
                직접 요청하지 않았다면 이 메일을 무시해 주세요.
                """
                        .formatted(purpose, code));
    }

    private Mail changedMail() {
        return new Mail(
                "[PingPong] 비밀번호가 바뀌었습니다",
                """
                PingPong 계정의 비밀번호가 바뀌었습니다.

                직접 바꾸지 않았다면 바로 비밀번호 찾기로 새 비밀번호를 정해 주세요. 모든 기기에서 로그아웃됩니다.
                %s
                """
                        .formatted(passwordScreen));
    }
}
