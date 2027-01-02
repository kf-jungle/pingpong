package com.pingpong.api.dm;

import com.pingpong.api.profile.UserResponse;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class DmRepository {
    record Room(String channelId, DmType type) {}

    private final JdbcClient db;

    DmRepository(JdbcClient db) {
        this.db = db;
    }

    boolean allExist(Collection<String> userIds) {
        return db.sql("SELECT count(*) FROM users WHERE user_id IN (:ids)")
                        .param("ids", userIds)
                        .query(Integer.class)
                        .single()
                == userIds.size();
    }

    Optional<String> findDirect(String userId, String peerId) {
        return db.sql(
                        """
                        SELECT channel_id FROM dm_pairs
                        WHERE (user_low_id = :user AND user_high_id = :peer)
                           OR (user_low_id = :peer AND user_high_id = :user)
                        """)
                .param("user", userId)
                .param("peer", peerId)
                .query(String.class)
                .optional();
    }

    String create(DmType type, Collection<String> memberIds) {
        var channelId =
                db.sql("INSERT INTO channels (type) VALUES (?) RETURNING channel_id")
                        .param(type == DmType.DIRECT ? "direct" : "group")
                        .query(String.class)
                        .single();
        for (var member : memberIds) {
            db.sql("INSERT INTO dm_members (channel_id, user_id) VALUES (?, ?)")
                    .params(channelId, member)
                    .update();
        }
        if (type == DmType.DIRECT) {
            // 정렬은 명단의 비교 규칙에 맡긴다. Java에서 정렬하면 DB 제약과 순서가 다를 수 있다.
            db.sql(
                            """
                            INSERT INTO dm_pairs (channel_id, user_low_id, user_high_id)
                            SELECT channel_id, min(user_id), max(user_id) FROM dm_members
                            WHERE channel_id = ? GROUP BY channel_id
                            """)
                    .param(channelId)
                    .update();
        }
        return channelId;
    }

    /** 1:1 대화방의 상대. 참여자가 아니거나 1:1이 아니면 비어 있다. */
    Optional<String> directPeer(String userId, String channelId) {
        return db.sql(
                        """
                        SELECT CASE WHEN user_low_id = :user THEN user_high_id ELSE user_low_id END
                        FROM dm_pairs
                        WHERE channel_id = :channel AND :user IN (user_low_id, user_high_id)
                        """)
                .param("user", userId)
                .param("channel", channelId)
                .query(String.class)
                .optional();
    }

    void show(String userId, String channelId) {
        db.sql("UPDATE dm_members SET hidden_at = NULL WHERE channel_id = ? AND user_id = ?")
                .params(channelId, userId)
                .update();
    }

    boolean hide(String userId, String channelId) {
        return db.sql(
                                """
                                UPDATE dm_members SET hidden_at = clock_timestamp()
                                WHERE channel_id = ? AND user_id = ?
                                """)
                        .params(channelId, userId)
                        .update()
                == 1;
    }

    boolean isMember(String userId, String channelId) {
        return db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM dm_members
                            WHERE channel_id = ? AND user_id = ?)
                        """)
                .params(channelId, userId)
                .query(Boolean.class)
                .single();
    }

    // 메시지가 저장되기 전이라 대화방을 만든 순서로 준다.
    List<Room> page(String userId, @Nullable String before, int limit) {
        return db.sql(
                        """
                        SELECT c.channel_id, c.type
                        FROM dm_members m JOIN channels c USING (channel_id)
                        WHERE m.user_id = :user AND m.hidden_at IS NULL
                          AND (:before::text IS NULL OR (c.created_at, c.channel_id) <
                              (SELECT created_at, channel_id FROM channels
                               WHERE channel_id = :before))
                        ORDER BY c.created_at DESC, c.channel_id DESC
                        LIMIT :limit
                        """)
                .param("user", userId)
                .param("before", before)
                .param("limit", limit)
                .query((rs, i) ->
                        new Room(
                                rs.getString("channel_id"),
                                rs.getString("type").equals("direct")
                                        ? DmType.DIRECT
                                        : DmType.GROUP))
                .list();
    }

    /** 대화방마다 참여자를 모은다. 조회한 본인을 맨 앞에 둔다. */
    Map<String, List<UserResponse>> members(String userId, Collection<String> channelIds) {
        var members = new HashMap<String, List<UserResponse>>();
        if (channelIds.isEmpty()) {
            return members;
        }
        db.sql(
                        """
                        SELECT m.channel_id, u.user_id, u.nickname, u.tag
                        FROM dm_members m JOIN users u USING (user_id)
                        WHERE m.channel_id IN (:channels)
                        ORDER BY u.user_id <> :user, u.nickname, u.tag
                        """)
                .param("channels", channelIds)
                .param("user", userId)
                .query(rs -> {
                    members.computeIfAbsent(rs.getString("channel_id"), id -> new ArrayList<>())
                            .add(
                                    new UserResponse(
                                            rs.getString("user_id"),
                                            rs.getString("nickname"),
                                            rs.getString("tag"),
                                            null,
                                            null,
                                            null));
                });
        return members;
    }
}
