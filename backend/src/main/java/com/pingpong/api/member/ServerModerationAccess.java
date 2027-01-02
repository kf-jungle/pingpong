package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(propagation = Propagation.MANDATORY)
class ServerModerationAccess {
    private final JdbcClient jdbc;
    private final ServerRoleDelegations delegations;

    ServerModerationAccess(JdbcClient jdbc, ServerRoleDelegations delegations) {
        this.jdbc = jdbc;
        this.delegations = delegations;
    }

    record Rank(String userId, boolean owner, boolean admin, Integer position) {}

    record Moderator(Rank actor, boolean delegated) {
        boolean allowed() {
            return actor.owner() || delegated;
        }

        boolean canModerate(Rank target) {
            if (!allowed() || actor.userId().equals(target.userId()) || target.owner())
                return false;
            if (actor.owner()) return true;
            if (target.admin()) return false;
            return actor.admin()
                    || target.position() == null
                    || (actor.position() != null && actor.position() < target.position());
        }
    }

    void lockServer(String serverId) {
        jdbc.sql("SELECT 1 FROM servers WHERE server_id = ? FOR NO KEY UPDATE")
                .param(serverId)
                .query(Integer.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    /** 호출자가 서버 행을 먼저 잠가 위임과 역할 순위가 같은 시점을 보게 한다. */
    Moderator moderator(String actor, String serverId) {
        Rank rank =
                jdbc.sql(
                                """
                                SELECT user_id, owner, administrator AS admin, top_position AS position FROM server_management_access
                                WHERE server_id = ? AND user_id = ?
                                """)
                        .params(serverId, actor)
                        .query(Rank.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        return new Moderator(
                rank,
                delegations
                        .delegatedTo(actor, serverId)
                        .contains(ServerRoleDelegations.Action.MODERATE_MEMBERS));
    }

    // 차단 해제 시에도 대상의 원래 역할을 비교해야 하므로 실행자만 활성 멤버 뷰로 확인한다.
    static final String TARGET_RANK =
            """
            SELECT t.server_id, t.user_id, t.user_id = s.owner_user_id AS owner,
                EXISTS (SELECT FROM server_member_roles mr
                        WHERE mr.server_id = t.server_id AND mr.user_id = t.user_id
                        AND mr.role_id = 'admin') AS admin,
                (SELECT min(r.position) FROM server_custom_role_assignments p
                 JOIN server_custom_roles r USING (server_id, role_id)
                 WHERE p.server_id = t.server_id AND p.user_id = t.user_id) AS position
            FROM server_members t JOIN servers s USING (server_id)
            """;

    void requireModerator(String actor, String serverId, String target) {
        lockServer(serverId);
        var moderator = moderator(actor, serverId);
        boolean allowed =
                jdbc.sql(TARGET_RANK + " WHERE t.server_id = ? AND t.user_id = ?")
                        .params(serverId, target)
                        .query(Rank.class)
                        .optional()
                        .map(moderator::canModerate)
                        .orElse(false);
        if (!allowed) throw new ApiException(ErrorCode.FORBIDDEN);
    }
}
