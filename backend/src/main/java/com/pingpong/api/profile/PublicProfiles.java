package com.pingpong.api.profile;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 다른 사람의 프로필 조회. 볼 수 있는 사이인지 확인하는 조건과 읽는 값을 한 쿼리에 둔다. */
@Repository
class PublicProfiles {
    private final JdbcClient db;

    PublicProfiles(JdbcClient db) {
        this.db = db;
    }

    /**
     * 같은 서버, 친구, 대기 중인 친구 요청, 같은 DM 중 하나라도 있어야 볼 수 있다.
     *
     * <p>없는 회원과 볼 수 없는 회원에게 같은 오류를 준다. 나누면 회원 ID가 있는지 알아낼 수 있다.
     */
    PublicProfileResponse get(String actor, String target, @Nullable String serverId) {
        if (serverId != null && !isMember(actor, serverId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        return db.sql(
                        """
                        SELECT u.user_id, coalesce(s.nickname, u.nickname) AS nickname,
                               u.nickname AS account_nickname, u.tag,
                               CASE WHEN b.blocked THEN NULL ELSE coalesce(s.bio, u.bio) END AS bio,
                               CASE WHEN b.blocked THEN NULL ELSE u.status_message END AS status_message
                        FROM users u
                        LEFT JOIN server_member_profiles s
                            ON s.user_id = u.user_id AND s.server_id = CAST(:server AS text)
                        CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM user_blocks
                            WHERE (blocker_id = :actor AND blocked_id = :target)
                               OR (blocker_id = :target AND blocked_id = :actor)) AS blocked) b
                        WHERE u.user_id = :target AND (
                            :actor = :target
                            OR EXISTS (SELECT 1 FROM server_members mine
                                JOIN server_members other ON other.server_id = mine.server_id
                                WHERE mine.user_id = :actor AND other.user_id = :target)
                            OR EXISTS (SELECT 1 FROM friendships
                                WHERE (user_low_id = :actor AND user_high_id = :target)
                                   OR (user_low_id = :target AND user_high_id = :actor))
                            OR EXISTS (SELECT 1 FROM friend_requests
                                WHERE (sender_id = :actor AND receiver_id = :target)
                                   OR (sender_id = :target AND receiver_id = :actor))
                            OR EXISTS (SELECT 1 FROM dm_members mine
                                JOIN dm_members other ON other.channel_id = mine.channel_id
                                WHERE mine.user_id = :actor AND other.user_id = :target))
                        """)
                .param("actor", actor)
                .param("target", target)
                .param("server", serverId)
                .query((rs, row) ->
                        new PublicProfileResponse(
                                rs.getString("user_id"),
                                rs.getString("nickname"),
                                rs.getString("account_nickname"),
                                rs.getString("tag"),
                                null,
                                rs.getString("bio"),
                                rs.getString("status_message")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));
    }

    private boolean isMember(String userId, String serverId) {
        return db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM server_members
                            WHERE server_id = ? AND user_id = ?)
                        """)
                .params(serverId, userId)
                .query(Boolean.class)
                .single();
    }
}
