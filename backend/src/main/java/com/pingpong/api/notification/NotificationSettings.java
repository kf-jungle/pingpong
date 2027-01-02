package com.pingpong.api.notification;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class NotificationSettings {
    private final JdbcClient db;
    private final ChannelAccess access;

    private final ServerAccess servers;

    NotificationSettings(JdbcClient db, ChannelAccess access, ServerAccess servers) {
        this.servers = servers;
        this.db = db;
        this.access = access;
    }

    @Transactional(readOnly = true)
    public NotificationResponse read(String user) {
        // 서버 자체도 한 행으로 돌려주므로 빈 서버의 설정도 바꿀 수 있다.
        var candidates =
                db.sql(
                                """
                                WITH visible AS (
                                SELECT server_id,server_name FROM server_member_access WHERE user_id=:u
                                ), targets AS (
                                SELECT server_id,server_name,NULL::text AS channel_id,NULL::text AS channel_name,NULL::boolean AS can_write FROM visible
                                UNION ALL
                                SELECT server_id,server_name,c.channel_id,c.name,NULL::boolean FROM visible JOIN channels c USING(server_id)
                                WHERE c.type IN ('text','announcement')
                                )
                                SELECT t.*,o.mode,CASE WHEN t.channel_id IS NULL THEN sm.mention_mask END AS mention_mask,
                                CASE WHEN t.channel_id IS NULL THEN s.allow_everyone END AS allow_everyone,coalesce(h.last_seq,0)::text AS latest_seq FROM targets t JOIN servers s USING(server_id)
                                JOIN server_members sm ON sm.server_id=t.server_id AND sm.user_id=:u
                                LEFT JOIN channel_message_heads h ON h.channel_id=t.channel_id
                                LEFT JOIN notification_overrides o
                                ON o.user_id=:u AND o.server_id=t.server_id AND o.channel_id IS NOT DISTINCT FROM t.channel_id
                                ORDER BY t.server_name,t.server_id,t.channel_id NULLS FIRST
                                """)
                        .param("u", user)
                        .query(NotificationTarget.class)
                        .list();
        // 채널 ID는 전역 고유하다. 목록을 읽은 뒤 권한을 한 번만 확인하고 읽기 거절은 응답에서 제외한다.
        var readable = access.readableTextChannels(user);
        var targets =
                candidates.stream()
                        .filter(t -> t.channelId() == null || readable.containsKey(t.channelId()))
                        .map(t ->
                                t.channelId() == null
                                        ? t
                                        : new NotificationTarget(
                                                t.serverId(),
                                                t.serverName(),
                                                t.channelId(),
                                                t.channelName(),
                                                t.mode(),
                                                t.latestSeq(),
                                                readable.get(t.channelId()),
                                                null,
                                                null))
                        .toList();
        var mutedDms =
                db.sql(
                                "SELECT channel_id FROM dm_members WHERE user_id=? AND muted ORDER BY channel_id")
                        .param(user)
                        .query(String.class)
                        .list();
        // 숨긴 대화도 새 글은 실시간으로 알리므로 함께 준다. 글이 없는 대화는 놓친 글도 없어 뺀다.
        var dms =
                db.sql(
                                """
                                SELECT channel_id,h.last_seq::text AS latest_seq,
                                NOT EXISTS (SELECT 1 FROM user_blocks b
                                WHERE (b.blocker_id,b.blocked_id) IN ((p.user_low_id,p.user_high_id),(p.user_high_id,p.user_low_id))) AS can_write
                                FROM dm_members JOIN dm_pairs p USING(channel_id) JOIN channel_message_heads h USING(channel_id)
                                WHERE user_id=? AND h.last_seq>0 ORDER BY channel_id
                                """)
                        .param(user)
                        .query(NotificationDm.class)
                        .list();
        return db.sql(
                        """
                        SELECT mode,mentions,allow_mentions_when_muted FROM notification_defaults WHERE user_id=?
                        """)
                .param(user)
                .query((r, i) ->
                        new NotificationResponse(
                                user,
                                r.getString(1),
                                r.getBoolean(2),
                                r.getBoolean(3),
                                targets,
                                mutedDms,
                                dms))
                .optional()
                .orElseGet(() ->
                        new NotificationResponse(user, "ALL", true, false, targets, mutedDms, dms));
    }

    @Transactional
    public NotificationResponse update(String user, NotificationChange change) {
        var mode = change.mode();
        var server = change.serverId();
        var channel = change.channelId();
        boolean scoped = server != null || channel != null;
        boolean flags = change.mentions() != null || change.allowMentionsWhenMuted() != null;
        var mask = change.mentionMask();
        var everyone = change.allowEveryone();
        if (mask != null || everyone != null) {
            if (server == null
                    || channel != null
                    || mode != null
                    || flags
                    || (mask != null && everyone != null))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            if (mask != null) {
                if (mask < 0 || mask > 7) throw new ApiException(ErrorCode.INVALID_REQUEST);
                if (db.sql(
                                        "UPDATE server_members SET mention_mask=? WHERE user_id=? AND server_id=?")
                                .params(mask, user, server)
                                .update()
                        != 1) throw new ApiException(ErrorCode.FORBIDDEN);
            } else if (db.sql(
                                    "UPDATE servers SET allow_everyone=? WHERE server_id=? AND owner_user_id=?")
                            .params(everyone, server, user)
                            .update()
                    != 1) throw new ApiException(ErrorCode.FORBIDDEN);
            return read(user);
        }
        if ((server != null && channel != null)
                || (scoped && flags)
                || (mode == null && !flags)
                || (mode != null
                        && !Set.of("ALL", "MENTIONS", "MUTE").contains(mode)
                        && !(scoped && mode.equals("INHERIT"))))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (!scoped) {
            db.sql("INSERT INTO notification_defaults(user_id) VALUES (?) ON CONFLICT DO NOTHING")
                    .param(user)
                    .update();
            db.sql(
                            """
                            UPDATE notification_defaults SET mode=coalesce(?,mode), mentions=coalesce(?,mentions),
                            allow_mentions_when_muted=coalesce(?,allow_mentions_when_muted) WHERE user_id=?
                            """)
                    .params(mode, change.mentions(), change.allowMentionsWhenMuted(), user)
                    .update();
        } else {
            if (channel != null) {
                if (isDm(channel)) {
                    access.require(user, channel, ChannelPermission.READ);
                    muteDm(user, channel, mode);
                    return read(user);
                }
                server =
                        db.sql(
                                        "SELECT server_id FROM channels WHERE channel_id=? AND type IN ('text','announcement')")
                                .param(channel)
                                .query(String.class)
                                .optional()
                                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
            }
            servers.holdPermissions(server);
            if (channel != null) access.require(user, channel, ChannelPermission.READ);
            if (!db.sql("SELECT 1 FROM server_member_access WHERE server_id=? AND user_id=?")
                    .params(server, user)
                    .query(Integer.class)
                    .optional()
                    .isPresent()) throw new ApiException(ErrorCode.FORBIDDEN);
            if ("INHERIT".equals(mode)) {
                db.sql(
                                "DELETE FROM notification_overrides WHERE user_id=? AND server_id=? AND channel_id IS NOT DISTINCT FROM ?")
                        .params(user, server, channel)
                        .update();
            } else {
                db.sql(
                                """
                                INSERT INTO notification_overrides(user_id,server_id,channel_id,mode) VALUES (?,?,?,?)
                                ON CONFLICT(user_id,server_id,channel_id) DO UPDATE SET mode=excluded.mode
                                """)
                        .params(user, server, channel, mode)
                        .update();
            }
        }
        return read(user);
    }

    private boolean isDm(String channel) {
        return db.sql("SELECT server_id IS NULL FROM channels WHERE channel_id=?")
                .param(channel)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    // 그룹에는 멘션 알림이 없고 물려받을 서버 설정도 없어, 이 대화만 끄거나 다시 켜기만 한다.
    private void muteDm(String user, String channel, String mode) {
        if (!List.of("MUTE", "INHERIT").contains(mode))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        int updated =
                db.sql("UPDATE dm_members SET muted=? WHERE channel_id=? AND user_id=?")
                        .params(mode.equals("MUTE"), channel, user)
                        .update();
        // 권한을 확인한 직후 그룹에서 나갔으면 바꿀 줄이 없다.
        if (updated == 0) throw new ApiException(ErrorCode.FORBIDDEN);
    }
}
