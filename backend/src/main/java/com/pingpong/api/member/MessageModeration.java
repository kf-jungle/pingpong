package com.pingpong.api.member;

import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** 채널 읽기와 본인 글 판단은 호출부에서 처리한다. 역할 순위는 숫자가 작을수록 높다. */
@Service
public class MessageModeration {
    private final JdbcClient db;
    private final ServerRoleDelegations delegations;

    MessageModeration(JdbcClient db, ServerRoleDelegations delegations) {
        this.db = db;
        this.delegations = delegations;
    }

    /** R072는 한 번에 전체를, 실제 삭제는 서버 공유 잠금 안에서 작성자 한 명만 검사한다. */
    Set<String> delegatedTargets(String actor, String server, @Nullable String author) {
        if (!delegations
                .delegatedTo(actor, server)
                .contains(ServerRoleDelegations.Action.MANAGE_MESSAGES)) return Set.of();
        return Set.copyOf(
                db.sql(
                                """
                                SELECT t.user_id FROM server_management_access a
                                JOIN server_management_access t USING (server_id)
                                WHERE a.server_id = ? AND a.user_id = ? AND NOT t.owner
                                  AND (a.administrator OR (NOT t.administrator AND
                                       (t.top_position IS NULL OR a.top_position <= t.top_position)))
                                """
                                        + (author == null ? "" : " AND t.user_id = ?"))
                        .params(
                                author == null
                                        ? new Object[] {server, actor}
                                        : new Object[] {server, actor, author})
                        .query(String.class)
                        .list());
    }

    public boolean canDelete(String actor, String channel, String author) {
        return db.sql(
                        """
                        SELECT s.server_id, s.owner_user_id = ? AS owner
                        FROM channels c JOIN servers s USING (server_id)
                        WHERE c.channel_id = ?
                        """)
                .params(actor, channel)
                .query((rs, i) -> new Server(rs.getString("server_id"), rs.getBoolean("owner")))
                .optional()
                .map(s -> s.owner() || delegatedTargets(actor, s.id(), author).contains(author))
                .orElse(false);
    }

    private record Server(String id, boolean owner) {}
}
