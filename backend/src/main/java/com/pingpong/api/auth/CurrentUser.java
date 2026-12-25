package com.pingpong.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.UUID;

/**
 * 방에 들어가기 전에 요청한 사람. 방 안에서는 RoomParticipant 를 쓴다.
 *
 * @param userId 회원 ID. 게스트면 null
 * @param guestId 게스트 ID. 회원이면 null
 */
public record CurrentUser(Type type, String userId, String guestId) {

    public enum Type {
        MEMBER,
        GUEST
    }

    private static final String GUEST_ID = "guest_id";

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
            return new CurrentUser(Type.MEMBER, member.getName(), null);
        }
        var session = request.getSession();
        var guestId = (String) session.getAttribute(GUEST_ID);
        if (guestId == null) {
            guestId = "g_" + UUID.randomUUID();
            session.setAttribute(GUEST_ID, guestId);
            session.setMaxInactiveInterval((int) GUEST_SESSION_TIMEOUT.toSeconds());
        }
        return new CurrentUser(Type.GUEST, null, guestId);
    }
}
