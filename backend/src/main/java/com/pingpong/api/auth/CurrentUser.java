package com.pingpong.api.auth;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.Principal;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 방에 들어가기 전에 요청한 사람. 방 안에서는 RoomParticipant 를 쓴다.
 *
 * @param userId 회원 ID. 게스트면 null
 * @param guestId 게스트 ID. 회원이면 null
 */
public record CurrentUser(
        Type type, String userId, String guestId, @JsonIgnore @Nullable UUID ownerSessionRef) {

    public CurrentUser(Type type, String userId, String guestId) {
        this(type, userId, guestId, null);
    }

    // 로그인 전용 쿠키를 DB에 복사하지 않는다. 동시에 연 두 탭도 같은 세션이면 참조가 같다.
    static UUID sessionRef(HttpSession session) {
        // 회원의 세션 ID 는 주기적으로 바뀐다. 로그인할 때 정한 값을 써야 바뀐 뒤에도 같은 방으로 복귀한다.
        return sessionRef(session.getId(), (String) session.getAttribute(MemberSessions.LOGIN_REF));
    }

    static UUID sessionRef(String id, @Nullable String login) {
        var ref = login == null ? id : login;
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            var bytes =
                    ByteBuffer.wrap(
                            digest.digest(("room-owner:" + ref).getBytes(StandardCharsets.UTF_8)));
            return new UUID(bytes.getLong(), bytes.getLong());
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** 복귀 조회로 새 게스트나 새 세션을 만들지 않는다. */
    public static Optional<CurrentUser> existing(HttpServletRequest request) {
        return existing(request, request.getUserPrincipal());
    }

    // 필터 안에서는 아직 request 에 회원이 연결되지 않아 직접 받는다.
    static Optional<CurrentUser> existing(HttpServletRequest request, @Nullable Principal member) {
        var session = request.getSession(false);
        if (session == null) return Optional.empty();
        if (member != null) {
            return Optional.of(
                    new CurrentUser(Type.MEMBER, member.getName(), null, sessionRef(session)));
        }
        return Optional.ofNullable((String) session.getAttribute(GUEST_ID))
                .map(id -> new CurrentUser(Type.GUEST, null, id, sessionRef(session)));
    }

    public enum Type {
        MEMBER,
        GUEST
    }

    static final String GUEST_ID = "guest_id";

    /** room_token 과 같은 24시간이다. 로그인하면 SecurityConfig 가 회원의 유지 시간으로 되돌린다. */
    private static final Duration GUEST_SESSION_TIMEOUT = Duration.ofHours(24);

    /**
     * 로그인하지 않았으면 세션에 게스트 ID 를 만들어 두고, 다음 요청부터 같은 ID 를 돌려준다.
     *
     * <p>처음 부르면 Redis 에 세션이 생기므로 초대 코드와 입력을 확인한 뒤에 부른다.
     */
    public static CurrentUser of(HttpServletRequest request) {
        var member = request.getUserPrincipal();
        if (member != null) {
            return new CurrentUser(
                    Type.MEMBER, member.getName(), null, sessionRef(request.getSession()));
        }
        var session = request.getSession();
        var guestId = (String) session.getAttribute(GUEST_ID);
        if (guestId == null) {
            guestId = "g_" + UUID.randomUUID();
            session.setAttribute(GUEST_ID, guestId);
            session.setMaxInactiveInterval((int) GUEST_SESSION_TIMEOUT.toSeconds());
        }
        return new CurrentUser(Type.GUEST, null, guestId, sessionRef(session));
    }
}
