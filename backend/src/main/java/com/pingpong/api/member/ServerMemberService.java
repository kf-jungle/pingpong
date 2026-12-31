package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ServerMemberService {
    private final JdbcClient jdbc;

    ServerMemberService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // 조회 도중 멤버가 떠나거나 권한이 바뀌어도 응답 전체가 같은 시점을 보도록 한 번에 읽는다.
    ServerMembersResponse list(String actor, String serverId) {
        record Row(String name, boolean owner, ServerMembersResponse.Member member) {}
        var rows =
                jdbc.sql(
                                """
                                SELECT a.server_name, a.owner, m.user_id, u.nickname, u.tag,
                                       CASE WHEN m.owner THEN 'owner' WHEN m.administrator THEN 'admin'
                                            ELSE 'member' END AS role
                                FROM server_member_access a
                                JOIN server_member_access m ON m.server_id = a.server_id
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
                                                rs.getString("role"))))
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
    void setAdmin(String actor, String serverId, String userId, String roleId, boolean assign) {
        // 소유권 변경과 대상 탈퇴가 권한 검사와 배정 사이에 끼어들지 않게 한다.
        boolean owner =
                jdbc.sql(
                                """
                                SELECT owner FROM server_member_access
                                WHERE server_id = :server AND user_id = :actor FOR SHARE
                                """)
                        .param("server", serverId)
                        .param("actor", actor)
                        .query(Boolean.class)
                        .optional()
                        .orElse(false);
        if (!owner || actor.equals(userId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }

        if (!"admin".equals(roleId)
                || jdbc.sql(
                                """
                                SELECT user_id FROM server_members
                                WHERE server_id = :server AND user_id = :target FOR UPDATE
                                """)
                        .param("server", serverId)
                        .param("target", userId)
                        .query(String.class)
                        .optional()
                        .isEmpty()) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }

        jdbc.sql(
                        assign
                                ? """
                                INSERT INTO server_member_roles (server_id, user_id, role_id)
                                VALUES (:server, :target, :role) ON CONFLICT DO NOTHING
                                """
                                : """
                                DELETE FROM server_member_roles
                                WHERE server_id = :server AND user_id = :target AND role_id = :role
                                """)
                .param("server", serverId)
                .param("target", userId)
                .param("role", roleId)
                .update();
    }
}
