package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@Tag(name = "메시지")
@RestController
@SecurityRequirement(name = "session")
class MessageSearch {
    private final ChannelAccess access;
    private final JdbcClient db;

    MessageSearch(ChannelAccess access, JdbcClient db) {
        this.access = access;
        this.db = db;
    }

    record Room(String channelId, String name, String type) {}

    record Hit(
            String messageId,
            String channelId,
            String channelSeq,
            String authorId,
            String nickname,
            String text,
            String translation,
            Instant createdAt) {}

    record Results(List<Room> channels, List<Hit> items, boolean more) {}

    private static ApiException invalid() {
        return new ApiException(ErrorCode.INVALID_REQUEST);
    }

    private static final int SIZE = 30;

    // 권한 목록과 메시지를 같은 스냅샷에서 읽는다. 결과를 먼저 잘라서 나중에 권한을 거르지 않는다.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    @GetMapping("/api/v1/messages/search")
    public Results search(
            Authentication auth,
            @RequestParam(required = false) String server,
            @RequestParam(required = false) String channel,
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "") String author,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant until,
            @RequestParam(required = false) Instant before,
            @RequestParam(name = "before_id", required = false) String beforeId) {
        String user = auth.getName();
        q = q.strip();
        author = author.strip();
        if (q.length() > 200
                || author.length() > 128
                || q.indexOf(0) >= 0
                || author.indexOf(0) >= 0
                || (from != null && until != null && !from.isBefore(until))
                || (before == null) != (beforeId == null)) throw invalid();
        // 서버를 지정하지 않으면 내 DM만 조회한다. 단일 채널 조회는 그 채널에서 범위를 유추한다.
        if (server == null && channel != null) {
            access.require(user, channel, ChannelPermission.READ);
            server =
                    db.sql(
                                    "SELECT server_id FROM channels WHERE channel_id=? AND server_id IS NOT NULL")
                            .param(channel)
                            .query(String.class)
                            .optional()
                            .orElse(null);
        }
        var rooms = server == null ? direct(user) : channels(user, server);
        var allowed =
                rooms.stream()
                        .map(Room::channelId)
                        .filter(id -> channel == null || channel.equals(id))
                        .toList();
        if (channel != null && allowed.isEmpty()) throw new ApiException(ErrorCode.FORBIDDEN);
        if (allowed.isEmpty()
                || (q.isEmpty()
                        && author.isEmpty()
                        && from == null
                        && until == null
                        && channel == null)) return new Results(rooms, List.of(), false);
        var hits =
                db.sql(
                                """
                                SELECT m.message_id,m.channel_id,m.channel_seq,m.author_id,u.nickname,m.body,t.translated_text,m.created_at
                                FROM messages m JOIN users u ON u.user_id=m.author_id
                                LEFT JOIN LATERAL (
                                  SELECT translated_text FROM message_search_translations
                                  WHERE message_id=m.message_id AND :q<>'' AND strpos(lower(translated_text),lower(:q))>0
                                  ORDER BY lang LIMIT 1
                                ) t ON true
                                WHERE m.channel_id IN (:rooms) AND m.message_type='TEXT' AND m.deleted_at IS NULL
                                  AND (:q='' OR strpos(lower(m.body),lower(:q))>0 OR t.translated_text IS NOT NULL)
                                  AND (:author='' OR u.user_id=:author OR lower(u.nickname)=lower(:author)
                                       OR lower(u.nickname||'#'||u.tag)=lower(:author))
                                  AND (:start::timestamptz IS NULL OR m.created_at>=:start)
                                  AND (:endAt::timestamptz IS NULL OR m.created_at<:endAt)
                                  AND (:cursor::timestamptz IS NULL OR (m.created_at,m.message_id)<(:cursor,:cursorId))
                                ORDER BY m.created_at DESC,m.message_id DESC LIMIT :size
                                """)
                        .param("q", q)
                        .param("rooms", allowed)
                        .param("author", author)
                        .param("start", timestamp(from))
                        .param("endAt", timestamp(until))
                        .param("cursor", timestamp(before))
                        .param("cursorId", beforeId)
                        .param("size", SIZE + 1)
                        .query((r, i) ->
                                new Hit(
                                        r.getString(1),
                                        r.getString(2),
                                        r.getString(3),
                                        r.getString(4),
                                        r.getString(5),
                                        r.getString(6),
                                        r.getString(7),
                                        r.getTimestamp(8).toInstant()))
                        .list();
        return new Results(rooms, hits.subList(0, Math.min(SIZE, hits.size())), hits.size() > SIZE);
    }

    private static Timestamp timestamp(Instant value) {
        return value == null ? null : Timestamp.from(value);
    }

    private List<Room> channels(String user, String server) {
        var ids = access.readableChannels(user, server).keySet();
        if (ids.isEmpty()) return List.of();
        return db.sql(
                        """
                        SELECT channel_id,name,type FROM channels WHERE channel_id IN (:ids)
                         AND type IN ('text','announcement') ORDER BY name,channel_id
                        """)
                .param("ids", ids)
                .query(Room.class)
                .list();
    }

    private List<Room> direct(String user) {
        return db.sql(
                        """
                        SELECT c.channel_id,coalesce(c.name,peer.nickname,'그룹 대화') AS name,c.type
                        FROM dm_members d JOIN channels c USING(channel_id)
                        LEFT JOIN dm_pairs p USING(channel_id)
                        LEFT JOIN users peer ON peer.user_id=CASE WHEN p.user_low_id=:user THEN p.user_high_id ELSE p.user_low_id END
                        WHERE d.user_id=:user AND c.server_id IS NULL
                         AND (c.type='group' OR (c.type='direct' AND :user IN (p.user_low_id,p.user_high_id)))
                         AND (d.hidden_at IS NULL OR EXISTS(SELECT 1 FROM messages m WHERE m.channel_id=d.channel_id
                               AND m.deleted_at IS NULL AND m.created_at>=d.hidden_at))
                        ORDER BY name,c.channel_id
                        """)
                .param("user", user)
                .query(Room.class)
                .list();
    }
}
