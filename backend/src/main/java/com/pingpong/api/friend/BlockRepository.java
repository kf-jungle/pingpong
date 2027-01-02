package com.pingpong.api.friend;

import com.pingpong.api.profile.UserResponse;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class BlockRepository {
    private final JdbcClient db;

    BlockRepository(JdbcClient db) {
        this.db = db;
    }

    void add(String actor, String target) {
        db.sql(
                        """
                        INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)
                        ON CONFLICT DO NOTHING
                        """)
                .params(actor, target)
                .update();
    }

    void remove(String actor, String target) {
        db.sql("DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?")
                .params(actor, target)
                .update();
    }

    /** 누가 차단했는지는 구분하지 않는다. 어느 쪽이 차단했든 서로 연락할 수 없다. */
    boolean between(FriendRepository.Pair pair) {
        return db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM user_blocks
                            WHERE (blocker_id = :low AND blocked_id = :high)
                               OR (blocker_id = :high AND blocked_id = :low))
                        """)
                .param("low", pair.low())
                .param("high", pair.high())
                .query(Boolean.class)
                .single();
    }

    List<UserResponse> list(String actor) {
        return db.sql(
                        """
                        SELECT u.user_id, u.nickname, u.tag
                        FROM user_blocks b JOIN users u ON u.user_id = b.blocked_id
                        WHERE b.blocker_id = ?
                        ORDER BY b.created_at DESC, u.user_id
                        """)
                .param(actor)
                .query((rs, i) -> FriendRepository.user(rs, 1))
                .list();
    }
}
