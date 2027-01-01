package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerAccess;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 서버 초대 링크. 만든 사람이 지금도 초대할 수 있을 때만 링크가 동작한다. 권한을 회수하면 그 사람이 퍼뜨린 링크도 함께 멈춘다. */
@Service
class ServerInviteService {
    private final JdbcClient jdbc;
    private final ServerAccess access;

    ServerInviteService(JdbcClient jdbc, ServerAccess access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    @Transactional
    Invite create(String userId, String serverId, InviteExpiry expiry) {
        access.holdPermissions(serverId);
        // 같은 사람이 동시에 두 번 만들면 뒤의 요청이 앞 링크를 보고 끝내도록 차례로 처리한다.
        jdbc.sql(
                        """
                        SELECT 1 FROM server_members
                        WHERE server_id = :server AND user_id = :user FOR NO KEY UPDATE
                        """)
                .param("server", serverId)
                .param("user", userId)
                .query(Integer.class)
                .optional();
        access.requireInvite(userId, serverId);
        jdbc.sql(
                        """
                        UPDATE server_invites SET revoked_at = clock_timestamp()
                        WHERE server_id = :server AND created_by = :user AND revoked_at IS NULL
                        """)
                .param("server", serverId)
                .param("user", userId)
                .update();
        return jdbc.sql(
                        """
                        INSERT INTO server_invites (code, server_id, created_by, expires_at)
                        VALUES (:code, :server, :user,
                                CURRENT_TIMESTAMP + CAST(:days AS integer) * interval '1 day')
                        RETURNING code, created_by, expires_at
                        """)
                .param("code", UUID.randomUUID().toString().replace("-", ""))
                .param("server", serverId)
                .param("user", userId)
                .param("days", expiry.days())
                .query((row, index) -> invite(row, true))
                .single();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<Invite> list(String userId, String serverId) {
        access.requireInvite(userId, serverId);
        boolean owner = isOwner(userId, serverId);
        return jdbc
                .sql(
                        """
                        SELECT code, created_by, expires_at FROM server_invites
                        WHERE server_id = :server AND revoked_at IS NULL
                          AND (expires_at IS NULL OR expires_at > clock_timestamp())
                        ORDER BY created_at, code
                        """)
                .param("server", serverId)
                .query((row, index) ->
                        invite(row, owner || row.getString("created_by").equals(userId)))
                .list()
                .stream()
                .filter(invite -> access.canInvite(invite.createdBy(), serverId))
                .toList();
    }

    /** 이미 끝난 링크를 다시 지워도 성공으로 답한다. */
    @Transactional
    void delete(String userId, String serverId, String code) {
        boolean owner = isOwner(userId, serverId);
        var createdBy =
                jdbc.sql(
                                """
                                SELECT created_by FROM server_invites
                                WHERE server_id = :server AND code = :code
                                """)
                        .param("server", serverId)
                        .param("code", code)
                        .query(String.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.INVITE_NOT_FOUND));
        if (!owner && !createdBy.equals(userId)) throw new ApiException(ErrorCode.FORBIDDEN);
        jdbc.sql(
                        """
                        UPDATE server_invites SET revoked_at = clock_timestamp()
                        WHERE code = :code AND revoked_at IS NULL
                        """)
                .param("code", code)
                .update();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ServerInvitePreviewResponse preview(String code) {
        return jdbc.sql(
                        """
                        SELECT s.server_id, s.name,
                               (SELECT count(*) FROM server_members m
                                WHERE m.server_id = s.server_id) AS member_count
                        FROM servers s WHERE s.server_id = :server
                        """)
                .param("server", activeServer(code, ""))
                .query(ServerInvitePreviewResponse.class)
                .single();
    }

    @Transactional
    Joined join(String userId, String code) {
        // 만들기와 같은 순서로 서버를 먼저 잠근다.
        jdbc.sql("SELECT server_id FROM server_invites WHERE code = :code")
                .param("code", code)
                .query(String.class)
                .optional()
                .ifPresent(access::holdPermissions);
        // 가입하는 사이에 링크를 지우면 어느 쪽이 먼저인지 정해지도록 잠근다.
        var serverId = activeServer(code, "FOR SHARE");
        boolean created =
                jdbc.sql(
                                        """
                                        INSERT INTO server_members (server_id, user_id)
                                        VALUES (:server, :user) ON CONFLICT DO NOTHING
                                        """)
                                .param("server", serverId)
                                .param("user", userId)
                                .update()
                        == 1;
        var server =
                jdbc.sql("SELECT server_id, name, owner_user_id FROM servers WHERE server_id = ?")
                        .param(serverId)
                        .query(ServerResponse.class)
                        .single();
        return new Joined(server, created);
    }

    private String activeServer(String code, String lock) {
        var link =
                jdbc.sql(
                                """
                                SELECT server_id, created_by,
                                       revoked_at IS NOT NULL
                                           OR coalesce(expires_at <= clock_timestamp(), false)
                                           AS ended
                                FROM server_invites WHERE code = :code
                                """
                                        + lock)
                        .param("code", code)
                        .query(Link.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.INVITE_NOT_FOUND));
        if (link.ended() || !access.canInvite(link.createdBy(), link.serverId())) {
            throw new ApiException(ErrorCode.INVITE_EXPIRED);
        }
        return link.serverId();
    }

    private boolean isOwner(String userId, String serverId) {
        return jdbc.sql(
                        """
                        SELECT owner FROM server_member_access
                        WHERE server_id = :server AND user_id = :user
                        """)
                .param("server", serverId)
                .param("user", userId)
                .query(Boolean.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    private static Invite invite(ResultSet row, boolean canDelete) throws SQLException {
        var expiresAt = row.getObject("expires_at", OffsetDateTime.class);
        return new Invite(
                row.getString("code"),
                row.getString("created_by"),
                expiresAt == null ? null : expiresAt.toInstant(),
                canDelete);
    }

    record Invite(String code, String createdBy, @Nullable Instant expiresAt, boolean canDelete) {}

    record Joined(ServerResponse server, boolean created) {}

    private record Link(String serverId, String createdBy, boolean ended) {}
}
