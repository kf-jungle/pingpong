package com.pingpong.api.chat;

import com.pingpong.api.chat.ScheduledMessageController.Draft;
import com.pingpong.api.chat.ScheduledMessageController.Reservation;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelAccess;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ScheduledMessages {
    private final JdbcClient db;
    private final MessageService messages;
    private final ChatAttachments attachments;

    private final ChannelAccess access;

    ScheduledMessages(
            JdbcClient db,
            MessageService messages,
            ChatAttachments attachments,
            ChannelAccess access) {
        this.access = access;
        this.db = db;
        this.messages = messages;
        this.attachments = attachments;
    }

    static Reservation map(ResultSet rs, int i) throws SQLException {
        return row(rs, null);
    }

    private static Reservation row(ResultSet rs, String destination) throws SQLException {
        return new Reservation(
                rs.getObject("scheduled_id", UUID.class),
                rs.getString("channel_id"),
                rs.getString("body"),
                rs.getTimestamp("send_at").toInstant(),
                List.of((String[]) rs.getArray("file_ids").getArray()),
                rs.getString("state"),
                rs.getInt("revision"),
                destination);
    }

    private static ApiException invalid() {
        return new ApiException(ErrorCode.INVALID_REQUEST);
    }

    private static ApiException missing() {
        return new ApiException(ErrorCode.NOT_FOUND);
    }

    private static List<String> files(Draft d) {
        return d.fileIds() == null ? List.of() : d.fileIds();
    }

    private static String body(Draft d) {
        return d.text() == null ? "" : d.text();
    }

    private void validate(String user, String channel, Draft d) {
        Instant now = Instant.now();
        if (d.sendAt() == null
                || !d.sendAt().isAfter(now)
                || d.sendAt().isAfter(now.plus(30, ChronoUnit.DAYS))
                || body(d).length() > 4000
                || body(d).indexOf(0) >= 0
                || (body(d).isBlank() && files(d).isEmpty())) throw invalid();
        messages.requireWriter(user, channel);
        attachments.verify(user, channel, files(d));
    }

    @Transactional
    public Reservation create(String user, String channel, Draft d) {
        if (d.requestId() == null || d.sendAt() == null) throw invalid();
        lockAuthor(user);
        var previous =
                db.sql("SELECT * FROM scheduled_messages WHERE author_id=? AND request_id=?")
                        .params(user, d.requestId())
                        .query(ScheduledMessages::map)
                        .optional();
        if (previous.isPresent()) {
            var row = previous.get();
            if (!row.channelId().equals(channel)
                    || !body(d).equals(row.text())
                    || !files(d).equals(row.fileIds())
                    || !row.sendAt().equals(d.sendAt().truncatedTo(ChronoUnit.MICROS)))
                throw invalid();
            return row;
        }
        validate(user, channel, d);
        checkLimit(user);
        return db.sql(
                        """
                        INSERT INTO scheduled_messages(author_id,channel_id,request_id,body,send_at,file_ids)
                        VALUES(?,?,?,?,?,?) RETURNING *
                        """)
                .params(
                        user,
                        channel,
                        d.requestId(),
                        body(d),
                        Timestamp.from(d.sendAt().truncatedTo(ChronoUnit.MICROS)),
                        new SqlArrayValue("text", files(d).toArray()))
                .query(ScheduledMessages::map)
                .single();
    }

    private void lockAuthor(String user) {
        // 동일 작성자의 중복 등록과 최대 50건 검사만 직렬화한다.
        db.sql("SELECT user_id FROM users WHERE user_id=? FOR NO KEY UPDATE")
                .param(user)
                .query(String.class)
                .single();
    }

    private void checkLimit(String user) {
        if (db.sql("SELECT count(*) FROM scheduled_messages WHERE author_id=? AND state='pending'")
                        .param(user)
                        .query(Integer.class)
                        .single()
                >= 50) throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
    }

    @Transactional(
            readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public List<Reservation> list(String user) {
        var readable = access.readableTextChannels(user);
        return db.sql(
                        """
                        SELECT r.*, c.server_id, s.name AS server_name,c.name AS room_name,
                               d.user_id IS NOT NULL AS member,peer.nickname AS peer_name
                        FROM scheduled_messages r JOIN channels c USING(channel_id)
                        LEFT JOIN servers s ON c.server_id=s.server_id
                        LEFT JOIN dm_members d ON d.channel_id=r.channel_id AND d.user_id=r.author_id
                        LEFT JOIN dm_pairs p ON p.channel_id=r.channel_id
                        LEFT JOIN users peer ON peer.user_id=CASE WHEN p.user_low_id=r.author_id THEN p.user_high_id
                            WHEN p.user_high_id=r.author_id THEN p.user_low_id END
                        WHERE r.author_id=? AND r.state IN ('pending','failed')
                        ORDER BY r.state DESC,r.send_at,r.scheduled_id
                        """)
                .param(user)
                .query((rs, i) -> {
                    String name = null;
                    if (rs.getString("server_id") != null
                            && readable.containsKey(rs.getString("channel_id")))
                        name = rs.getString("server_name") + " · " + rs.getString("room_name");
                    else if (rs.getBoolean("member"))
                        name =
                                rs.getString("room_name") != null
                                        ? rs.getString("room_name")
                                        : rs.getString("peer_name");
                    return row(rs, name);
                })
                .list();
    }

    // 마지막 참여자가 나가면 대화방을 잠근 뒤 예약까지 삭제한다. 수정·발송도 같은 순서를 지킨다.
    // 서버 채널과 1:1 대화는 기존 권한 검사의 잠금 순서를 유지한다.
    static void lockGroupBeforeReservation(JdbcClient db, UUID id, String author) {
        db.sql(
                        """
                        SELECT 1 FROM channels c JOIN scheduled_messages r USING (channel_id)
                        WHERE r.scheduled_id=? AND r.author_id=? AND c.type='group'
                        FOR KEY SHARE OF c
                        """)
                .params(id, author)
                .query(Integer.class)
                .optional();
    }

    @Transactional
    public Reservation edit(String user, UUID id, Draft d) {
        lockAuthor(user);
        lockGroupBeforeReservation(db, id, user);
        var item =
                db.sql(
                                """
                                SELECT * FROM scheduled_messages WHERE author_id=? AND scheduled_id=?
                                  AND state IN ('pending','failed') FOR UPDATE
                                """)
                        .params(user, id)
                        .query(ScheduledMessages::map)
                        .optional()
                        .orElseThrow(ScheduledMessages::missing);
        if (d.revision() == null || d.revision() != item.revision()) throw invalid();
        if ("failed".equals(item.state())) checkLimit(user);
        validate(user, item.channelId(), d);
        return db.sql(
                        """
                        UPDATE scheduled_messages SET body=?,send_at=?,file_ids=?,revision=revision+1,state='pending',finished_at=NULL
                        WHERE scheduled_id=? RETURNING *
                        """)
                .params(
                        body(d),
                        Timestamp.from(d.sendAt()),
                        new SqlArrayValue("text", files(d).toArray()),
                        id)
                .query(ScheduledMessages::map)
                .single();
    }

    void cancel(String user, UUID id) {
        if (db.sql(
                                """
                                UPDATE scheduled_messages SET state='cancelled',body=NULL,file_ids='{}',finished_at=clock_timestamp()
                                WHERE scheduled_id=? AND author_id=? AND state IN ('pending','failed')
                                """)
                        .params(id, user)
                        .update()
                != 1) throw missing();
    }
}
