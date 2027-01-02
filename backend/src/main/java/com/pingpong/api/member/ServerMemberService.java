package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ServerMemberService {
    private final JdbcClient jdbc;

    private final ServerAccess access;
    private final ServerModerationAccess moderation;

    ServerMemberService(JdbcClient jdbc, ServerAccess access, ServerModerationAccess moderation) {
        this.access = access;
        this.moderation = moderation;
        this.jdbc = jdbc;
    }

    @Transactional
    ServerMembersResponse list(String actor, String serverId) {
        access.holdPermissions(serverId);
        var moderator = moderation.moderator(actor, serverId);
        record Row(String name, ServerMembersResponse.Member member) {}
        var rows =
                jdbc.sql(
                                """
                                SELECT m.server_name, m.user_id, u.nickname, u.tag, m.owner, m.administrator,
                                       m.top_position, coalesce(m.role_ids, ARRAY[]::text[]) AS role_ids,
                                       CASE WHEN a.timeout_until > statement_timestamp() THEN a.timeout_until END AS timeout_until
                                FROM server_management_access m
                                JOIN server_member_access a USING(server_id, user_id)
                                JOIN users u ON u.user_id = m.user_id
                                WHERE m.server_id = :server
                                ORDER BY m.owner DESC, m.user_id
                                """)
                        .param("server", serverId)
                        .query((rs, index) -> {
                            var rank =
                                    new ServerModerationAccess.Rank(
                                            rs.getString("user_id"),
                                            rs.getBoolean("owner"),
                                            rs.getBoolean("administrator"),
                                            rs.getObject("top_position", Integer.class));
                            boolean canModerate = moderator.canModerate(rank);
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
                                            List.of((String[]) rs.getArray("role_ids").getArray()),
                                            canModerate,
                                            until != null
                                                            && (canModerate
                                                                    || actor.equals(rank.userId()))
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
    }
}
