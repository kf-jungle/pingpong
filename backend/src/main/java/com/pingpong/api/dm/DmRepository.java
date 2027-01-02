package com.pingpong.api.dm;

import com.pingpong.api.profile.UserResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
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
    record Room(String channelId, DmType type, @Nullable String name) {}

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

    String create(
            DmType type, @Nullable String name, String creatorId, Collection<String> otherIds) {
        var channelId =
                db.sql("INSERT INTO channels (type, name) VALUES (?, ?) RETURNING channel_id")
                        .params(type == DmType.DIRECT ? "direct" : "group", name)
                        .query(String.class)
                        .single();
        db.sql("INSERT INTO dm_members (channel_id, user_id) VALUES (?, ?)")
                .params(channelId, creatorId)
                .update();
        addMembers(channelId, otherIds);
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

    /** 만든 시각부터 숨긴 것으로 적어, 글이 하나도 없는 대화방은 목록에 보이지 않고 첫 글부터 보이게 한다. */
    void addMembers(String channelId, Collection<String> userIds) {
        for (var user : userIds) {
            db.sql(
                            """
                            INSERT INTO dm_members (channel_id, user_id, hidden_at)
                            SELECT channel_id, ?, created_at FROM channels WHERE channel_id = ?
                            """)
                    .params(user, channelId)
                    .update();
        }
    }

    Optional<Room> find(String userId, String channelId) {
        return db.sql(
                        """
                        SELECT c.channel_id, c.type, c.name
                        FROM channels c JOIN dm_members m USING (channel_id)
                        WHERE c.channel_id = ? AND m.user_id = ? AND c.server_id IS NULL
                        """)
                .params(channelId, userId)
                .query(DmRepository::room)
                .optional();
    }

    /**
     * 이름과 참여자를 바꾸는 동안 다른 변경과 전송을 기다리게 한다. 참여자가 아니면 {@code false}다.
     *
     * <p>잠그지 않으면 마지막 두 사람이 동시에 나갈 때 서로 남아 있다고 보고, 아무도 없는 대화방과 글이 남는다.
     */
    boolean lock(String userId, String channelId) {
        return db.sql(
                        """
                        SELECT 1 FROM channels c JOIN dm_members m USING (channel_id)
                        WHERE c.channel_id = ? AND m.user_id = ? FOR UPDATE OF c, m
                        """)
                .params(channelId, userId)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    private static Room room(ResultSet row, int index) throws SQLException {
        return new Room(
                row.getString("channel_id"),
                row.getString("type").equals("direct") ? DmType.DIRECT : DmType.GROUP,
                row.getString("name"));
    }

    void rename(String channelId, @Nullable String name) {
        db.sql("UPDATE channels SET name = ? WHERE channel_id = ?")
                .params(name, channelId)
                .update();
    }

    List<String> memberIds(String channelId) {
        return db.sql("SELECT user_id FROM dm_members WHERE channel_id = ?")
                .param(channelId)
                .query(String.class)
                .list();
    }

    void leave(String userId, String channelId) {
        db.sql("DELETE FROM dm_members WHERE channel_id = ? AND user_id = ?")
                .params(channelId, userId)
                .update();
    }

    /** 글, 순번도 외래 키로 함께 지워진다. */
    void delete(String channelId) {
        db.sql("DELETE FROM channels WHERE channel_id = ?").param(channelId).update();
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

    /** 마지막 글이 늦은 순. 기준 대화방을 그새 숨겼어도 이어서 줄 수 있게 숨긴 것까지 모은 뒤 거른다. */
    List<Room> page(String userId, @Nullable String before, int limit) {
        return db.sql(
                        """
                        WITH rooms AS (
                            SELECT c.channel_id, c.type, c.name,
                                   coalesce(last.created_at, c.created_at) AS active_at,
                                   (m.hidden_at IS NULL OR last.created_at >= m.hidden_at) AS visible
                            FROM dm_members m JOIN channels c USING (channel_id)
                            LEFT JOIN LATERAL (
                                SELECT created_at FROM messages
                                WHERE channel_id = c.channel_id AND deleted_at IS NULL AND pin_target IS NULL AND (thread_root_id IS NULL OR shared_seq IS NOT NULL)
                                ORDER BY coalesce(shared_seq,channel_seq) DESC LIMIT 1
                            ) last ON true
                            WHERE m.user_id = :user AND c.server_id IS NULL
                        )
                        SELECT channel_id, type, name FROM rooms
                        WHERE visible
                          AND (:before::text IS NULL OR (active_at, channel_id) <
                              (SELECT active_at, channel_id FROM rooms WHERE channel_id = :before))
                        ORDER BY active_at DESC, channel_id DESC
                        LIMIT :limit
                        """)
                .param("user", userId)
                .param("before", before)
                .param("limit", limit)
                .query(DmRepository::room)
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
