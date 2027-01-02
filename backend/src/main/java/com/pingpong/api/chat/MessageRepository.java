package com.pingpong.api.chat;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class MessageRepository {
    private final JdbcClient db;

    MessageRepository(JdbcClient db) {
        this.db = db;
    }

    private static final String FIELDS =
            """
            SELECT m.*, %s AS display_seq, u.nickname, u.tag, active.message_id IS NOT NULL AS pinned,
                   (SELECT coalesce(t.shared_seq,t.channel_seq) FROM messages t WHERE t.message_id=m.pin_target) AS target_seq,
                   (SELECT count(*) FROM messages a WHERE a.channel_id=m.channel_id AND a.thread_root_id=m.message_id AND a.deleted_at IS NULL) AS replies,
                   q.channel_seq AS quote_seq,qu.nickname AS quote_name,left(q.body,160) AS quote_body,q.edited_at IS NOT NULL AS quote_edited
            FROM messages m JOIN users u ON u.user_id=m.author_id
            LEFT JOIN messages q ON q.message_id=m.reply_to_id AND q.channel_id=m.channel_id AND q.deleted_at IS NULL
            LEFT JOIN users qu ON qu.user_id=q.author_id
            LEFT JOIN messages active ON active.pin_target=m.message_id
                 AND active.unpinned_at IS NULL AND active.deleted_at IS NULL
            WHERE m.channel_id=:channel
            """;

    private static final String CHANNEL_SEQ = "coalesce(m.shared_seq,m.channel_seq)";
    private static final String SELECT = FIELDS.formatted(CHANNEL_SEQ);

    record Stored(MessageResponse message, String tag) {}

    private static Stored map(ResultSet r, int index) throws SQLException {
        boolean deleted = r.getString("body") == null;
        if (deleted && r.getInt("replies") == 0) throw new ApiException(ErrorCode.NOT_FOUND);
        return new Stored(
                new MessageResponse(
                        r.getString("message_id"),
                        r.getString("channel_id"),
                        deleted
                                ? new MessageAuthor("deleted", "")
                                : new MessageAuthor(
                                        r.getString("author_id"), r.getString("nickname")),
                        deleted ? "" : r.getString("body"),
                        Lang.valueOf(r.getString("lang").toUpperCase(Locale.ROOT)),
                        deleted ? null : r.getString("reply_to_id"),
                        r.getString("thread_root_id"),
                        List.of(),
                        List.of(),
                        r.getBoolean("pinned"),
                        deleted || r.getTimestamp("edited_at") == null
                                ? null
                                : r.getTimestamp("edited_at").toInstant(),
                        r.getTimestamp("created_at").toInstant(),
                        r.getString("display_seq"),
                        // 일반 메시지 응답 형식은 그대로 유지한다.
                        "TEXT".equals(r.getString("message_type"))
                                ? null
                                : r.getString("message_type"),
                        "ROOM_INVITE".equals(r.getString("message_type"))
                                ? new MessageResponse.RoomInvite(
                                        r.getString("invite_id"),
                                        r.getString("invite_room_id"),
                                        r.getString("invite_room_name"),
                                        r.getString("invite_status"))
                                : null,
                        r.getString("pin_target") == null
                                ? null
                                : new MessageResponse.PinNotice(
                                        r.getString("pin_target"),
                                        r.getString("target_seq"),
                                        r.getTimestamp("unpinned_at") != null),
                        r.getLong("reaction_version"),
                        deleted || r.getString("quote_seq") == null
                                ? null
                                : new MessageResponse.Quote(
                                        r.getString("quote_seq"),
                                        r.getString("quote_name"),
                                        r.getString("quote_body"),
                                        r.getBoolean("quote_edited")),
                        r.getInt("replies"),
                        deleted,
                        r.getObject("shared_seq") != null,
                        r.getLong("shared_seq") > r.getLong("channel_seq"),
                        false,
                        r.getLong("shared_seq") > r.getLong("channel_seq")
                                ? r.getString("channel_seq")
                                : null),
                deleted ? "" : r.getString("tag"));
    }

    List<MessageResponse> pins(String channel) {
        return db.sql(
                        SELECT
                                + """
                                AND m.deleted_at IS NULL AND active.channel_id=:channel
                                ORDER BY active.channel_seq DESC LIMIT 10
                                """)
                .param("channel", channel)
                .query((r, i) -> map(r, i).message())
                .list();
    }

    MessageResponse notice(String channel, String notice) {
        return db.sql(SELECT + " AND m.message_id=:notice AND m.deleted_at IS NULL")
                .param("channel", channel)
                .param("notice", notice)
                .query(MessageRepository::map)
                .single()
                .message();
    }

    void lockConversation(String channel, String user) {
        if (db.sql(
                        "SELECT 1 FROM channels c JOIN dm_members d USING(channel_id) WHERE c.channel_id=? AND d.user_id=? AND c.type IN ('direct','group') FOR SHARE OF c,d")
                .params(channel, user)
                .query(Integer.class)
                .optional()
                .isEmpty()) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    boolean lockDirect(String channel) {
        return db.sql("SELECT 1 FROM channels WHERE channel_id=? AND type='direct' FOR SHARE")
                .param(channel)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    /** 읽거나 쓰는 동안 이 사람이 그룹에서 나가지 못하게 한다. 그룹이 아니거나 참여자가 아니면 거짓이다. */
    boolean lockGroup(String channel, String user) {
        return db.sql(
                        """
                        SELECT 1 FROM channels c JOIN dm_members d USING (channel_id)
                        WHERE c.channel_id=? AND d.user_id=? AND c.type='group'
                        FOR KEY SHARE OF c,d
                        """)
                .params(channel, user)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    void lockChannel(String channel, String user) {
        // 강퇴·차단과 같은 순서로 서버를 먼저 잠그고, 대기가 끝난 뒤 새 스냅샷에서 소속을 확인한다.
        String server =
                db.sql(
                                """
                                SELECT s.server_id FROM servers s JOIN channels c USING(server_id)
                                WHERE c.channel_id=? FOR SHARE OF s
                                """)
                        .param(channel)
                        .query(String.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (db.sql(
                        """
                        SELECT 1 FROM channels c JOIN server_member_access m USING(server_id)
                        WHERE c.server_id=? AND c.channel_id=? AND m.user_id=? AND c.type IN ('text','announcement')
                        FOR SHARE OF c
                        """)
                .params(server, channel, user)
                .query(Integer.class)
                .optional()
                .isEmpty()) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    long head(String channel) {
        return db.sql("SELECT last_seq FROM channel_message_heads WHERE channel_id=?")
                .param(channel)
                .query(Long.class)
                .optional()
                .orElse(0L);
    }

    void lockHead(String channel) {
        db.sql("INSERT INTO channel_message_heads(channel_id) VALUES (?) ON CONFLICT DO NOTHING")
                .param(channel)
                .update();
        db.sql("SELECT last_seq FROM channel_message_heads WHERE channel_id=? FOR UPDATE")
                .param(channel)
                .query(Long.class)
                .single();
    }

    Optional<Stored> find(String channel, String user, String client) {
        return db.sql(SELECT + " AND m.author_id=:author AND m.client_message_id=:client")
                .param("channel", channel)
                .param("author", user)
                .param("client", client)
                .query((r, i) -> {
                    if (r.getString("body") == null) throw new ApiException(ErrorCode.NOT_FOUND);
                    return map(r, i);
                })
                .optional();
    }

    Stored insert(
            String channel,
            String user,
            String client,
            String body,
            MessageResponse.@Nullable RoomInvite invite) {
        return insert(channel, user, client, body, invite == null ? "TEXT" : "ROOM_INVITE", invite);
    }

    /** 환영 글. 들어온 멤버가 작성자다. */
    Stored insertJoined(String channel, String user, String client, String body) {
        return insert(channel, user, client, body, "MEMBER_JOINED", null);
    }

    private Stored insert(
            String channel,
            String user,
            String client,
            String body,
            String type,
            MessageResponse.@Nullable RoomInvite invite) {
        int inserted =
                db.sql(
                                """
                                WITH advanced AS (
                                UPDATE channel_message_heads SET last_seq=last_seq+1 WHERE channel_id=:channel RETURNING last_seq
                                )
                                INSERT INTO messages(channel_id,channel_seq,author_id,client_message_id,body,lang,
                                    message_type,invite_id,invite_room_id,invite_room_name,invite_status)
                                SELECT :channel,last_seq,user_id,:client,:body,coalesce(speak_lang,'ko'),
                                    :type,:invite,:room,:name,:status FROM advanced,users WHERE user_id=:author
                                ON CONFLICT DO NOTHING
                                """)
                        .param("channel", channel)
                        .param("author", user)
                        .param("client", client)
                        .param("body", body)
                        .param("type", type)
                        .param("invite", invite == null ? null : invite.inviteId())
                        .param("room", invite == null ? null : invite.roomId())
                        .param("name", invite == null ? null : invite.roomName())
                        .param("status", invite == null ? null : invite.status())
                        .update();
        // 같은 요청을 다른 DM에서 동시에 썼다면 순번 증가까지 함께 되돌린다.
        if (inserted != 1) throw new ApiException(ErrorCode.INVALID_REQUEST);
        return find(channel, user, client).orElseThrow();
    }

    List<MessageResponse> last(Collection<String> channels) {
        if (channels.isEmpty()) return List.of();
        return db.sql(
                        """
                        SELECT m.*,coalesce(m.shared_seq,m.channel_seq) AS display_seq,0 AS replies,NULL AS quote_seq,u.nickname,u.tag,active.message_id IS NOT NULL AS pinned
                        FROM channels c
                        CROSS JOIN LATERAL (
                            SELECT * FROM messages
                            WHERE channel_id=c.channel_id AND deleted_at IS NULL AND pin_target IS NULL AND (thread_root_id IS NULL OR shared_seq IS NOT NULL)
                            ORDER BY coalesce(shared_seq,channel_seq) DESC LIMIT 1
                        ) m
                        JOIN users u ON u.user_id=m.author_id
                        LEFT JOIN messages active ON active.pin_target=m.message_id
                            AND active.unpinned_at IS NULL AND active.deleted_at IS NULL
                        WHERE c.channel_id IN (:channels)
                        """)
                .param("channels", channels)
                .query((r, i) -> map(r, i).message())
                .list();
    }

    List<MessageResponse> page(
            String channel,
            long lower,
            long upper,
            boolean forward,
            int count,
            String thread,
            boolean includeThreads) {
        boolean all = thread == null && includeThreads;
        String seq = thread != null ? "m.channel_seq" : CHANNEL_SEQ;
        String filter =
                thread != null
                        ? " AND m.thread_root_id=:root AND m.deleted_at IS NULL"
                        : (all ? "" : " AND (m.thread_root_id IS NULL OR m.shared_seq IS NOT NULL)")
                                + " AND (m.deleted_at IS NULL OR EXISTS (SELECT 1 FROM messages a WHERE a.channel_id=m.channel_id AND a.thread_root_id=m.message_id AND a.deleted_at IS NULL))";
        var query =
                db.sql(
                                FIELDS.formatted(seq)
                                        + filter
                                        + " AND "
                                        + seq
                                        + " > :lower AND "
                                        + seq
                                        + " <= :upper ORDER BY "
                                        + seq
                                        + (forward ? " ASC" : " DESC")
                                        + " LIMIT :count")
                        .param("channel", channel)
                        .param("lower", lower)
                        .param("upper", upper)
                        .param("count", count);
        if (thread != null) query = query.param("root", thread);
        return query.query((r, i) -> map(r, i).message()).list();
    }

    void checkParent(String channel, String id, String root, boolean opening) {
        var row =
                db.sql(
                                """
                                SELECT 1 FROM messages m WHERE channel_id=:channel AND message_id=:id AND message_type='TEXT'
                                AND thread_root_id IS NOT DISTINCT FROM cast(:root AS text)
                                AND (deleted_at IS NULL OR (:opening AND EXISTS (
                                 SELECT 1 FROM messages r WHERE r.channel_id=m.channel_id AND r.thread_root_id=m.message_id AND r.deleted_at IS NULL)))
                                FOR UPDATE OF m
                                """)
                        .param("channel", channel)
                        .param("id", id)
                        .param("root", root)
                        .param("opening", opening)
                        .query(Integer.class)
                        .optional();
        if (row.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
    }

    Stored link(Stored saved, SendMessageRequest request) {
        var m = saved.message();
        if (request.replyToId() == null && request.threadRootId() == null) return saved;
        db.sql(
                        "UPDATE messages SET reply_to_id=?,thread_root_id=?,shared_seq=CASE WHEN ? THEN channel_seq END WHERE message_id=?")
                .params(
                        request.replyToId(),
                        request.threadRootId(),
                        Boolean.TRUE.equals(request.shareToChannel()),
                        m.messageId())
                .update();
        return find(m.channelId(), m.author().userId(), request.clientMessageId()).orElseThrow();
    }

    void share(String channel, String id) {
        db.sql(
                        """
                        WITH advanced AS (UPDATE channel_message_heads SET last_seq=last_seq+1 WHERE channel_id=? RETURNING last_seq)
                        UPDATE messages SET shared_seq=advanced.last_seq FROM advanced WHERE message_id=?
                        """)
                .params(channel, id)
                .update();
    }

    MessageResponse lockText(String channel, String id) {
        return db.sql(
                        SELECT
                                + " AND m.message_id=:id AND m.message_type='TEXT' AND m.deleted_at IS NULL FOR UPDATE OF m")
                .param("channel", channel)
                .param("id", id)
                .query(MessageRepository::map)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND))
                .message();
    }

    MessageResponse edit(String channel, String id, String text) {
        db.sql(
                        """
                        UPDATE messages SET body=?, role_audience=NULL, edited_at=GREATEST(clock_timestamp(),edited_at + interval '1 microsecond')
                        WHERE channel_id=? AND message_id=?
                        """)
                .params(text, channel, id)
                .update();
        return lockText(channel, id);
    }

    void delete(MessageResponse message, String actor, boolean inServer) {
        String id = message.messageId();
        db.sql(
                        "UPDATE messages SET body=NULL,role_audience=NULL,deleted_at=clock_timestamp() WHERE message_id=?")
                .param(id)
                .update();
        db.sql(
                        """
                        INSERT INTO deleted_message_contents(message_id,body,expires_at)
                        SELECT message_id,?,deleted_at + interval '720 hours' FROM messages WHERE message_id=?
                        """)
                .params(message.text(), id)
                .update();
        if (inServer)
            db.sql(
                            """
                            INSERT INTO pending_message_deletions(message_id,server_id,channel_id,actor_user_id,target_user_id,applied_at)
                            SELECT m.message_id,c.server_id,m.channel_id,?,m.author_id,m.deleted_at
                            FROM messages m JOIN channels c USING(channel_id) WHERE message_id=?
                            """)
                    .params(actor, id)
                    .update();
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelayString = "1m")
    void purgeExpired() {
        db.sql("DELETE FROM deleted_message_contents WHERE expires_at <= now()").update();
    }
}
