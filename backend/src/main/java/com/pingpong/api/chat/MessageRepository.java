package com.pingpong.api.chat;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.file.FileResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class MessageRepository {
    private final JdbcClient db;

    private final JsonMapper json;

    MessageRepository(JdbcClient db, JsonMapper json) {
        this.json = json;
        this.db = db;
    }

    private static final String SELECT =
            """
            SELECT m.*, u.nickname, u.tag, active.message_id IS NOT NULL AS pinned,
                   (SELECT t.channel_seq FROM messages t WHERE t.message_id=m.pin_target) AS target_seq
            FROM messages m JOIN users u ON u.user_id=m.author_id
            LEFT JOIN messages active ON active.pin_target=m.message_id
                 AND active.unpinned_at IS NULL AND active.deleted_at IS NULL
            WHERE m.channel_id=:channel
            """;

    record Stored(MessageResponse message, String tag) {}

    private Stored map(ResultSet r, int index) throws SQLException {
        if (r.getString("body") == null) throw new ApiException(ErrorCode.NOT_FOUND);
        return new Stored(
                new MessageResponse(
                        r.getString("message_id"),
                        r.getString("channel_id"),
                        new MessageAuthor(r.getString("author_id"), r.getString("nickname")),
                        r.getString("body"),
                        Lang.valueOf(r.getString("lang").toUpperCase(Locale.ROOT)),
                        null,
                        null,
                        "[]".equals(r.getString("attachments"))
                                ? List.of()
                                : List.of(
                                        json.readValue(
                                                r.getString("attachments"), FileResponse[].class)),
                        List.of(),
                        r.getBoolean("pinned"),
                        r.getTimestamp("edited_at") == null
                                ? null
                                : r.getTimestamp("edited_at").toInstant(),
                        r.getTimestamp("created_at").toInstant(),
                        r.getString("channel_seq"),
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
                        r.getString("link_preview") == null
                                ? null
                                : json.readValue(
                                        r.getString("link_preview"),
                                        MessageResponse.LinkPreview.class)),
                r.getString("tag"));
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
                .query(this::map)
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
                .query(this::map)
                .optional();
    }

    Stored insert(
            String channel,
            String user,
            String client,
            String body,
            MessageResponse.@Nullable RoomInvite invite) {
        return insert(
                channel,
                user,
                client,
                body,
                invite == null ? "TEXT" : "ROOM_INVITE",
                invite,
                List.of());
    }

    /** 환영 글. 들어온 멤버가 작성자다. */
    Stored insertJoined(String channel, String user, String client, String body) {
        return insert(channel, user, client, body, "MEMBER_JOINED", null, List.of());
    }

    Stored insertText(
            String channel, String user, String client, String body, List<FileResponse> files) {
        return insert(channel, user, client, body, "TEXT", null, files);
    }

    private Stored insert(
            String channel,
            String user,
            String client,
            String body,
            String type,
            MessageResponse.@Nullable RoomInvite invite,
            List<FileResponse> files) {
        int inserted =
                db.sql(
                                """
                                WITH advanced AS (
                                UPDATE channel_message_heads SET last_seq=last_seq+1 WHERE channel_id=:channel RETURNING last_seq
                                )
                                INSERT INTO messages(channel_id,channel_seq,author_id,client_message_id,body,lang,
                                    message_type,invite_id,invite_room_id,invite_room_name,invite_status,attachments)
                                SELECT :channel,last_seq,user_id,:client,:body,coalesce(speak_lang,'ko'),
                                    :type,:invite,:room,:name,:status,CAST(:files AS jsonb) FROM advanced,users WHERE user_id=:author
                                ON CONFLICT DO NOTHING
                                """)
                        .param("channel", channel)
                        .param("author", user)
                        .param("client", client)
                        .param("body", body)
                        .param("files", json.writeValueAsString(files))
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
                        SELECT m.*,u.nickname,u.tag,active.message_id IS NOT NULL AS pinned
                        FROM channels c
                        CROSS JOIN LATERAL (
                            SELECT * FROM messages
                            WHERE channel_id=c.channel_id AND deleted_at IS NULL AND pin_target IS NULL
                            ORDER BY channel_seq DESC LIMIT 1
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

    List<MessageResponse> page(String channel, long lower, long upper, boolean forward, int count) {
        return db.sql(
                        SELECT
                                + """
                                AND m.deleted_at IS NULL AND m.channel_seq > :lower AND m.channel_seq <= :upper
                                ORDER BY m.channel_seq
                                """
                                + (forward ? " ASC" : " DESC")
                                + " LIMIT :count")
                .param("channel", channel)
                .param("lower", lower)
                .param("upper", upper)
                .param("count", count)
                .query((r, i) -> map(r, i).message())
                .list();
    }

    MessageResponse lockText(String channel, String id) {
        return db.sql(
                        SELECT
                                + " AND m.message_id=:id AND m.message_type='TEXT' AND m.deleted_at IS NULL FOR UPDATE OF m")
                .param("channel", channel)
                .param("id", id)
                .query(this::map)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND))
                .message();
    }

    MessageResponse edit(String channel, String id, String text) {
        db.sql(
                        """
                        UPDATE messages SET body=?, link_preview=NULL, edited_at=GREATEST(clock_timestamp(),edited_at + interval '1 microsecond')
                        WHERE channel_id=? AND message_id=?
                        """)
                .params(text, channel, id)
                .update();
        return lockText(channel, id);
    }

    Optional<MessageResponse> preview(MessageResponse original, MessageResponse.LinkPreview card) {
        // URL을 읽는 동안 수정·삭제한 글에 이전 카드가 붙지 않게 한다.
        int count =
                db.sql(
                                """
                                UPDATE messages SET link_preview=CAST(? AS jsonb)
                                WHERE message_id=? AND deleted_at IS NULL AND edited_at IS NOT DISTINCT FROM CAST(? AS timestamptz)
                                AND link_preview IS NULL
                                """)
                        .params(
                                json.writeValueAsString(card),
                                original.messageId(),
                                original.editedAt() == null ? null : original.editedAt().toString())
                        .update();
        return count == 1
                ? Optional.of(lockText(original.channelId(), original.messageId()))
                : Optional.empty();
    }

    void delete(MessageResponse message, String actor, boolean inServer) {
        String id = message.messageId();
        db.sql(
                        "UPDATE messages SET body=NULL,link_preview=NULL,attachments='[]',deleted_at=clock_timestamp() WHERE message_id=?")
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
        db.sql(
                        """
                        UPDATE messages SET link_preview=NULL
                        WHERE link_preview IS NOT NULL AND coalesce(edited_at,created_at)<now()-interval '7 days'
                        """)
                .update();
        db.sql("DELETE FROM deleted_message_contents WHERE expires_at <= now()").update();
    }
}
