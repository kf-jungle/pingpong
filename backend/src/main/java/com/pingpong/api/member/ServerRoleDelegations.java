package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 사용자 정의 역할에 명시한 위임만 다룬다. 채널 접근이나 제재 대상 등 개별 동작의 인가는 별도다. */
@Service
public class ServerRoleDelegations {
    enum Action {
        MANAGE_MESSAGES,
        MODERATE_MEMBERS,
        MANAGE_SERVER
    }

    private final JdbcClient jdbc;
    private final ServerAccess access;

    ServerRoleDelegations(JdbcClient jdbc, ServerAccess access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    /** 명시적 제재 위임은 현재 서버의 활성 회원에게만 유효하다. 관리자 권한과는 별개다. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void requireReportReview(String actor, String serverId) {
        access.holdPermissions(serverId);
        boolean owner =
                jdbc.sql(
                                "SELECT owner FROM server_member_access WHERE server_id = ? AND user_id = ?")
                        .params(serverId, actor)
                        .query(Boolean.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (!owner && !delegatedTo(actor, serverId).contains(Action.MODERATE_MEMBERS))
            throw new ApiException(ErrorCode.FORBIDDEN);
    }

    Set<Action> forRole(String actor, String serverId, String roleId) {
        return jdbc.sql(
                        """
                        SELECT r.role_id, d.action
                        FROM servers s
                        LEFT JOIN server_custom_roles r ON r.server_id = s.server_id AND r.role_id = :role
                        LEFT JOIN server_role_delegations d ON d.server_id = r.server_id AND d.role_id = r.role_id
                        WHERE s.server_id = :server AND s.owner_user_id = :actor
                        """)
                .param("actor", actor)
                .param("server", serverId)
                .param("role", roleId)
                .query(rs -> {
                    if (!rs.next()) throw new ApiException(ErrorCode.FORBIDDEN);
                    if (rs.getString("role_id") == null)
                        throw new ApiException(ErrorCode.NOT_FOUND);
                    var actions = EnumSet.noneOf(Action.class);
                    do {
                        String value = rs.getString("action");
                        if (value != null)
                            actions.add(Action.valueOf(value.toUpperCase(Locale.ROOT)));
                    } while (rs.next());
                    return Set.copyOf(actions);
                });
    }

    /** 빈 집합은 해당 역할의 위임만 회수한다. 역할 삭제·배정과 같은 서버 행을 먼저 잠근다. */
    @Transactional
    void replace(String actor, String serverId, String roleId, Set<Action> actions) {
        access.lockOwner(actor, serverId);
        var requested = Set.copyOf(actions);
        var current = forRole(actor, serverId, roleId);
        if (current.equals(requested)) return;
        jdbc.sql("DELETE FROM server_role_delegations WHERE server_id = ? AND role_id = ?")
                .params(serverId, roleId)
                .update();
        for (var action : requested) {
            jdbc.sql(
                            "INSERT INTO server_role_delegations (server_id,role_id,action) VALUES (?,?,?)")
                    .params(serverId, roleId, action.name().toLowerCase(Locale.ROOT))
                    .update();
        }
    }

    /** 배정이 사라진 역할의 위임이 남지 않도록 요청마다 현재 서버의 배정만 합산한다. */
    Set<Action> delegatedTo(String userId, String serverId) {
        return Set.copyOf(
                jdbc.sql(
                                """
                                SELECT DISTINCT d.action
                                FROM server_custom_role_assignments a
                                JOIN server_role_delegations d USING (server_id, role_id)
                                WHERE a.server_id = ? AND a.user_id = ?
                                """)
                        .params(serverId, userId)
                        .query((rs, index) ->
                                Action.valueOf(rs.getString("action").toUpperCase(Locale.ROOT)))
                        .list());
    }
}
