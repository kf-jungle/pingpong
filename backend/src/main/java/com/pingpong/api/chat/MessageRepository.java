package com.pingpong.api.chat;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class MessageRepository {
    private final JdbcClient db;

    MessageRepository(JdbcClient db) {
        this.db = db;
    }

    private static final String SELECT =
            """
            SELECT m.*,u.nickname,u.tag FROM messages m JOIN users u ON u.user_id=m.author_id
            WHERE m.channel_id=:channel
            """;

    record Stored(MessageResponse message, String tag) {}

    private static Stored map(ResultSet r, int index) throws SQLException {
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
                        List.of(),
                        List.of(),
                        false,
                        null,
                        r.getTimestamp("created_at").toInstant(),
                        r.getString("channel_seq"),
                        "ROOM_INVITE".equals(r.getString("message_type"))
                                ? new MessageResponse.RoomInvite(
                                        r.getString("invite_id"),
                                        r.getString("invite_room_id"),
                                        r.getString("invite_room_name"),
                                        r.getString("invite_status"))
                                : null),
                r.getString("tag"));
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
        // 권한 확인과 실제 접근 사이에 소속이 삭제되거나 채널이 바뀌지 않도록 한다.
        if (db.sql(
                        """
                        SELECT 1 FROM channels c JOIN server_members m ON m.server_id=c.server_id
                        JOIN servers s ON s.server_id=c.server_id
                        WHERE c.channel_id=? AND m.user_id=? AND c.type IN ('text','announcement')
                        FOR SHARE OF c,m,s
                        """)
                .params(channel, user)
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
                .query(MessageRepository::map)
                .optional();
    }

    Stored insert(
            String channel,
            String user,
            String client,
            String body,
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
                        .param("type", invite == null ? "TEXT" : "ROOM_INVITE")
                        .param("invite", invite == null ? null : invite.inviteId())
                        .param("room", invite == null ? null : invite.roomId())
                        .param("name", invite == null ? null : invite.roomName())
                        .param("status", invite == null ? null : invite.status())
                        .update();
        // 같은 요청을 다른 DM에서 동시에 썼다면 순번 증가까지 함께 되돌린다.
        if (inserted != 1) throw new ApiException(ErrorCode.INVALID_REQUEST);
        return find(channel, user, client).orElseThrow();
    }

    Map<String, MessageResponse> last(Collection<String> channels) {
        if (channels.isEmpty()) return Map.of();
        return db
                .sql(
                        """
                        SELECT m.*,u.nickname,u.tag FROM channels c
                        CROSS JOIN LATERAL (
                            SELECT * FROM messages
                            WHERE channel_id=c.channel_id AND deleted_at IS NULL
                            ORDER BY channel_seq DESC LIMIT 1
                        ) m
                        JOIN users u ON u.user_id=m.author_id
                        WHERE c.channel_id IN (:channels)
                        """)
                .param("channels", channels)
                .query((r, i) -> map(r, i).message())
                .list()
                .stream()
                .collect(Collectors.toMap(MessageResponse::channelId, Function.identity()));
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
}
