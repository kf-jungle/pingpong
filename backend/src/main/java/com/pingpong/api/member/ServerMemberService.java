package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.Presence;
import com.pingpong.api.room.ChannelCalls;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ServerMemberService {
    private final JdbcClient jdbc;

    private final ServerAccess access;
    private final ChannelCalls calls;
    private final Presence presence;

    private final MessageModeration moderation;

    ServerMemberService(
            JdbcClient jdbc,
            ServerAccess access,
            ChannelCalls calls,
            Presence presence,
            MessageModeration moderation) {
        this.moderation = moderation;
        this.access = access;
        this.presence = presence;
        this.jdbc = jdbc;
        this.calls = calls;
    }

    // 위임과 멤버 목록을 동일한 시점에서 읽는다.
    @Transactional(
            readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    ServerMembersResponse list(String actor, String serverId) {
        var targets = moderation.delegatedTargets(actor, serverId, null);
        record Row(String name, boolean owner, ServerMembersResponse.Member member) {}
        var rows =
                jdbc.sql(
                                """
                                SELECT a.server_name, a.owner, m.user_id, u.nickname, u.tag, coalesce(m.role_ids, ARRAY[]::text[]) AS role_ids,
                                       CASE WHEN m.owner THEN 'owner' WHEN m.administrator THEN 'admin'
                                            ELSE 'member' END AS role,
                                       EXISTS (SELECT 1 FROM user_blocks b
                                           WHERE (b.blocker_id = :actor AND b.blocked_id = m.user_id)
                                              OR (b.blocker_id = m.user_id AND b.blocked_id = :actor)) AS blocked
                                FROM server_member_access a
                                JOIN server_management_access m ON m.server_id = a.server_id
                                JOIN users u ON u.user_id = m.user_id
                                WHERE a.server_id = :server AND a.user_id = :actor
                                ORDER BY m.owner DESC, m.user_id
                                """)
                        .param("server", serverId)
                        .param("actor", actor)
                        .query((rs, index) ->
                                new Row(
                                        rs.getString("server_name"),
                                        rs.getBoolean("owner"),
                                        new ServerMembersResponse.Member(
                                                rs.getString("user_id"),
                                                rs.getString("nickname"),
                                                rs.getString("tag"),
                                                rs.getString("role"),
                                                rs.getBoolean("owner")
                                                        || actor.equals(rs.getString("user_id"))
                                                        || targets.contains(
                                                                rs.getString("user_id")),
                                                List.of(
                                                        (String[])
                                                                rs.getArray("role_ids").getArray()),
                                                // 차단한 사이에는 접속 여부를 알리지 않는다.
                                                rs.getBoolean("blocked")
                                                        ? Presence.OFFLINE
                                                        : presence.of(rs.getString("user_id")))))
                        .list();
        if (rows.isEmpty()) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        return new ServerMembersResponse(
                serverId,
                rows.getFirst().name(),
                rows.getFirst().owner(),
                rows.stream().map(Row::member).toList());
    }

    @Transactional
    void setRole(String actor, String serverId, String userId, String roleId, boolean assign) {
        access.lockOwner(actor, serverId);
        if (actor.equals(userId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }

        // 배정 도중 탈퇴하거나 다른 서버의 역할을 연결할 수 없도록 대상을 먼저 확인한다.
        if (jdbc.sql(
                        """
                        SELECT user_id FROM server_members
                        WHERE server_id = :server AND user_id = :target
                        AND (:role = 'admin' OR EXISTS (
                            SELECT 1 FROM server_custom_roles
                            WHERE server_id = :server AND role_id = :role
                        )) FOR UPDATE
                        """)
                .param("server", serverId)
                .param("target", userId)
                .param("role", roleId)
                .query(String.class)
                .optional()
                .isEmpty()) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }

        String table =
                "admin".equals(roleId) ? "server_member_roles" : "server_custom_role_assignments";
        String sql =
                assign
                        ? """
                        INSERT INTO %s (server_id, user_id, role_id)
                        VALUES (:server, :target, :role) ON CONFLICT DO NOTHING
                        """
                        : """
                        DELETE FROM %s
                        WHERE server_id = :server AND user_id = :target AND role_id = :role
                        """;
        jdbc.sql(sql.formatted(table))
                .param("server", serverId)
                .param("target", userId)
                .param("role", roleId)
                .update();
        // 역할을 받아도 그 역할의 거부 규칙 때문에 못 보게 되는 채널이 있을 수 있다.
        calls.leaveHidden(serverId);
    }
}
