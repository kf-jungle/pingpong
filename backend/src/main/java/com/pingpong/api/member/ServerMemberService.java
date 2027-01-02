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
    private final ServerModerationAccess moderation;
    private final Presence presence;

    private final MessageModeration messages;

    ServerMemberService(
            JdbcClient jdbc,
            ServerAccess access,
            ChannelCalls calls,
            ServerModerationAccess moderation,
            Presence presence,
            MessageModeration messages) {
        this.messages = messages;
        this.access = access;
        this.moderation = moderation;
        this.presence = presence;
        this.jdbc = jdbc;
        this.calls = calls;
    }

    // 서버 행을 잠가 위임, 역할 순위와 멤버 목록이 바뀌지 않는 동안 읽는다.
    @Transactional
    ServerMembersResponse list(String actor, String serverId) {
        access.holdPermissions(serverId);
        var moderator = moderation.moderator(actor, serverId);
        var deletable = messages.delegatedTargets(actor, serverId, null);
        record Row(String name, ServerMembersResponse.Member member) {}
        var rows =
                jdbc.sql(
                                """
                                SELECT m.server_name, m.user_id, u.nickname, u.tag, m.owner, m.administrator,
                                       m.top_position, coalesce(m.role_ids, ARRAY[]::text[]) AS role_ids,
                                       CASE WHEN a.timeout_until > statement_timestamp() THEN a.timeout_until END AS timeout_until,
                                       EXISTS (SELECT 1 FROM user_blocks b
                                           WHERE (b.blocker_id = :actor AND b.blocked_id = m.user_id)
                                              OR (b.blocker_id = m.user_id AND b.blocked_id = :actor)) AS blocked
                                FROM server_management_access m
                                JOIN server_member_access a USING(server_id, user_id)
                                JOIN users u ON u.user_id = m.user_id
                                WHERE m.server_id = :server
                                ORDER BY m.owner DESC, m.user_id
                                """)
                        .param("server", serverId)
                        .param("actor", actor)
                        .query((rs, index) -> {
                            var rank =
                                    new ServerModerationAccess.Rank(
                                            rs.getString("user_id"),
                                            rs.getBoolean("owner"),
                                            rs.getBoolean("administrator"),
                                            rs.getObject("top_position", Integer.class));
                            boolean canModerate = moderator.canModerate(rank);
                            boolean self = actor.equals(rank.userId());
                            var until = rs.getTimestamp("timeout_until");
                            return new Row(
                                    rs.getString("server_name"),
                                    new ServerMembersResponse.Member(
                                            rank.userId(),
                                            rs.getString("nickname"),
                                            rs.getString("tag"),
                                            rank.owner()
                                                    ? "owner"
                                                    : rank.admin() ? "admin" : "member",
                                            moderator.actor().owner()
                                                    || self
                                                    || deletable.contains(rank.userId()),
                                            List.of((String[]) rs.getArray("role_ids").getArray()),
                                            // 차단한 사이에는 접속 여부를 알리지 않는다.
                                            rs.getBoolean("blocked")
                                                    ? Presence.OFFLINE
                                                    : presence.of(rank.userId()),
                                            canModerate,
                                            until != null && (canModerate || self)
                                                    ? until.toInstant()
                                                    : null));
                        })
                        .list();
        if (rows.isEmpty()) throw new ApiException(ErrorCode.FORBIDDEN);
        return new ServerMembersResponse(
                serverId,
                rows.getFirst().name(),
                moderator.actor().owner(),
                moderator.allowed(),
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
                        SELECT m.user_id FROM server_members m JOIN server_member_access a USING (server_id, user_id)
                        WHERE m.server_id = :server AND m.user_id = :target
                        AND (:role = 'admin' OR EXISTS (
                            SELECT 1 FROM server_custom_roles
                            WHERE server_id = :server AND role_id = :role
                        )) FOR UPDATE OF m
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
