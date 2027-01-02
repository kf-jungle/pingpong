package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class MessageActivityRepository {
    private final JdbcClient db;

    MessageActivityRepository(JdbcClient db) {
        this.db = db;
    }

    record Target(String type, long version) {}

    Target target(String channel, String id, boolean lock) {
        return db.sql(
                        "SELECT CASE WHEN thread_root_id IS NOT NULL AND shared_seq IS NULL THEN 'THREAD_ONLY' ELSE message_type END,reaction_version FROM messages WHERE channel_id=? AND message_id=? AND deleted_at IS NULL"
                                + (lock ? " FOR UPDATE" : ""))
                .params(channel, id)
                .query((r, i) -> new Target(r.getString(1), r.getLong(2)))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    // 조회자가 누구인지에 따라 mine이 다르므로 소켓 공용 값으로 저장하지 않는다.
    List<MessageResponse> decorate(String user, List<MessageResponse> rows) {
        if (rows.isEmpty()) return rows;
        Map<String, List<MessageReaction>> result = new HashMap<>();
        db.sql(
                        """
                        SELECT message_id,emoji,count(*) AS total,bool_or(user_id=:viewer) AS mine
                        FROM message_reactions WHERE message_id IN (:ids)
                        GROUP BY message_id,emoji ORDER BY min(display_order)
                        """)
                .param("viewer", user)
                .param("ids", rows.stream().map(MessageResponse::messageId).toList())
                .query(
                        (org.springframework.jdbc.core.RowCallbackHandler)
                                r ->
                                        result.computeIfAbsent(
                                                        r.getString(1), k -> new ArrayList<>())
                                                .add(
                                                        new MessageReaction(
                                                                r.getString(2),
                                                                r.getInt(3),
                                                                r.getBoolean(4))));
        var roles =
                rows.stream().anyMatch(m -> m.text().contains("<@&"))
                        ? db.sql(
                                        "SELECT message_id FROM messages WHERE message_id IN (:ids) AND :viewer=ANY(role_audience)")
                                .param(
                                        "ids",
                                        rows.stream().map(MessageResponse::messageId).toList())
                                .param("viewer", user)
                                .query(String.class)
                                .list()
                        : List.<String>of();
        return rows.stream()
                .map(m ->
                        m.deleted()
                                ? m
                                : m.forViewer(
                                        result.getOrDefault(m.messageId(), List.of()),
                                        roles.contains(m.messageId())))
                .toList();
    }

    boolean react(String user, String id, String emoji, boolean add, long version) {
        // 같은 종류의 첫 참여자가 취소해도 마지막 반응이 사라질 때까지 기존 순서를 유지한다.
        int changed =
                add
                        ? db.sql(
                                        """
                                        INSERT INTO message_reactions(message_id,user_id,emoji,display_order)
                                        SELECT :id,:user,:emoji,coalesce(min(display_order),:version) FROM message_reactions WHERE message_id=:id AND emoji=:emoji
                                        ON CONFLICT DO NOTHING
                                        """)
                                .param("id", id)
                                .param("user", user)
                                .param("emoji", emoji)
                                .param("version", version)
                                .update()
                        : db.sql(
                                        "DELETE FROM message_reactions WHERE message_id=? AND user_id=? AND emoji=?")
                                .params(id, user, emoji)
                                .update();
        if (changed == 0) return false;
        db.sql("UPDATE messages SET reaction_version=? WHERE message_id=?")
                .params(version, id)
                .update();
        return true;
    }

    record Count(String emoji, int count) {}

    List<Count> counts(String id) {
        return db.sql(
                        "SELECT emoji,count(*) AS total FROM message_reactions WHERE message_id=? GROUP BY emoji ORDER BY min(display_order)")
                .param(id)
                .query((r, i) -> new Count(r.getString(1), r.getInt(2)))
                .list();
    }

    record Person(String userId, String nickname, String cursor) {}

    List<Person> people(String id, String emoji, long after, int size) {
        return db.sql(
                        """
                        SELECT r.user_id,u.nickname,r.reaction_id FROM message_reactions r JOIN users u USING(user_id)
                        WHERE r.message_id=? AND r.emoji=? AND r.reaction_id>? ORDER BY r.reaction_id LIMIT ?
                        """)
                .params(id, emoji, after, size)
                .query((r, i) -> new Person(r.getString(1), r.getString(2), r.getString(3)))
                .list();
    }

    Optional<String> server(String channel) {
        return db.sql("SELECT server_id FROM channels WHERE channel_id=? AND server_id IS NOT NULL")
                .param(channel)
                .query(String.class)
                .optional();
    }

    Optional<String> current(String id) {
        return db.sql(
                        "SELECT message_id FROM messages WHERE pin_target=? AND unpinned_at IS NULL AND deleted_at IS NULL")
                .param(id)
                .query(String.class)
                .optional();
    }

    String pin(String channel, String id, String user) {
        if (db.sql(
                                "SELECT count(*) FROM messages WHERE channel_id=? AND pin_target IS NOT NULL AND unpinned_at IS NULL AND deleted_at IS NULL")
                        .param(channel)
                        .query(Integer.class)
                        .single()
                >= 10) throw new ApiException(ErrorCode.PIN_LIMIT_REACHED);
        return db.sql(
                        """
                        WITH advanced AS (UPDATE channel_message_heads SET last_seq=last_seq+1 WHERE channel_id=? RETURNING last_seq)
                        INSERT INTO messages(channel_id,channel_seq,author_id,client_message_id,body,lang,message_type,pin_target)
                        SELECT ?,last_seq,?,gen_random_uuid()::text,'','ko','PIN_NOTICE',? FROM advanced RETURNING message_id
                        """)
                .params(channel, channel, user, id)
                .query(String.class)
                .single();
    }

    void release(String notice) {
        db.sql("UPDATE messages SET unpinned_at=clock_timestamp() WHERE message_id=?")
                .param(notice)
                .update();
    }
}
