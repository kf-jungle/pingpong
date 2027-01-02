package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ModerationRequest.Action;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class ServerModerationService {
    private final JdbcClient jdbc;
    private final ServerAccess access;
    private final ServerModerationAccess moderation;

    ServerModerationService(
            JdbcClient jdbc, ServerAccess access, ServerModerationAccess moderation) {
        this.jdbc = jdbc;
        this.access = access;
        this.moderation = moderation;
    }

    ServerBansResponse listBans(String actor, String serverId) {
        access.holdPermissions(serverId);
        var moderator = moderation.moderator(actor, serverId);
        if (!moderator.allowed()) throw new ApiException(ErrorCode.FORBIDDEN);
        var items =
                jdbc.sql(
                                """
                                SELECT t.user_id, t.owner, t.admin, t.position, u.nickname, u.tag, x.banned_at
                                FROM server_moderation x
                                JOIN (%s) t USING (server_id, user_id)
                                JOIN users u USING (user_id)
                                WHERE x.server_id = ? AND x.banned_at IS NOT NULL
                                ORDER BY x.banned_at DESC, t.user_id
                                """
                                        .formatted(ServerModerationAccess.TARGET_RANK))
                        .param(serverId)
                        .query((rs, index) -> {
                            var rank =
                                    new ServerModerationAccess.Rank(
                                            rs.getString("user_id"),
                                            rs.getBoolean("owner"),
                                            rs.getBoolean("admin"),
                                            rs.getObject("position", Integer.class));
                            return new ServerBansResponse.Item(
                                    rank.userId(),
                                    rs.getString("nickname"),
                                    rs.getString("tag"),
                                    rs.getTimestamp("banned_at").toInstant(),
                                    moderator.canModerate(rank));
                        })
                        .list();
        return new ServerBansResponse(serverId, items);
    }

    void apply(
            String actor,
            String serverId,
            String target,
            Action action,
            ModerationRequest request) {
        request.validate(actor, action);
        moderation.lockServer(serverId);
        String kind = action.name().toLowerCase(Locale.ROOT);
        // 완료된 탈퇴·강퇴는 대상이 없거나 재가입했을 수 있으므로 상태 변경 전에 중복을 판정한다.
        var previous =
                jdbc.sql(
                                """
                                SELECT target_user_id = ? AND action = ?
                                    AND duration_seconds IS NOT DISTINCT FROM ?
                                    AND reason IS NOT DISTINCT FROM ?
                                FROM server_moderation_actions
                                WHERE server_id = ? AND actor_user_id = ? AND request_id = ?
                                """)
                        .params(
                                target,
                                kind,
                                request.durationSeconds(),
                                request.reason(),
                                serverId,
                                actor,
                                request.requestId())
                        .query(Boolean.class)
                        .optional();
        if (previous.isPresent()) {
            if (!previous.get()) throw new ApiException(ErrorCode.MODERATION_CONFLICT);
            return;
        }
        if (action == Action.LEAVE) {
            if (!actor.equals(target)
                    || !jdbc.sql(
                                    "SELECT NOT owner FROM server_member_access WHERE server_id = ? AND user_id = ?")
                            .params(serverId, actor)
                            .query(Boolean.class)
                            .optional()
                            .orElse(false)) throw new ApiException(ErrorCode.FORBIDDEN);
        } else {
            moderation.requireModerator(actor, serverId, target);
        }

        Instant now =
                jdbc.sql("SELECT clock_timestamp()").query(Timestamp.class).single().toInstant();
        var current =
                jdbc.sql(
                                """
                                SELECT banned_at IS NOT NULL AS banned, timeout_until
                                FROM server_moderation WHERE server_id = ? AND user_id = ?
                                """)
                        .params(serverId, target)
                        .query((rs, i) -> {
                            var until = rs.getTimestamp("timeout_until");
                            return new ModerationState(
                                    rs.getBoolean("banned"),
                                    until == null ? null : until.toInstant());
                        })
                        .optional()
                        .orElse(new ModerationState(false, null));
        if (current.banned() != (action == Action.UNBAN)
                || (action == Action.CLEAR_TIMEOUT && !current.timedOut(now)))
            throw new ApiException(ErrorCode.MODERATION_CONFLICT);

        switch (action) {
            case LEAVE, KICK -> {
                if (jdbc.sql("DELETE FROM server_members WHERE server_id = ? AND user_id = ?")
                                .params(serverId, target)
                                .update()
                        != 1) throw new ApiException(ErrorCode.MODERATION_CONFLICT);
            }
            case TIMEOUT ->
                    save(
                            serverId,
                            target,
                            current.timeout(now, Duration.ofSeconds(request.durationSeconds())),
                            now);
            case CLEAR_TIMEOUT -> save(serverId, target, current.clearTimeout(), now);
            case BAN -> save(serverId, target, current.ban(request.reason()), now);
            case UNBAN -> save(serverId, target, current.unban(request.reason()), now);
        }

        jdbc.sql(
                        """
                        INSERT INTO server_moderation_actions
                            (server_id, actor_user_id, request_id, target_user_id, action, duration_seconds, reason, applied_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        serverId,
                        actor,
                        request.requestId(),
                        target,
                        kind,
                        request.durationSeconds(),
                        request.reason(),
                        Timestamp.from(now))
                .update();
    }

    private void save(String serverId, String target, ModerationState state, Instant now) {
        if (!state.banned() && state.timeoutUntil() == null) {
            jdbc.sql("DELETE FROM server_moderation WHERE server_id = ? AND user_id = ?")
                    .params(serverId, target)
                    .update();
            return;
        }
        jdbc.sql(
                        """
                        INSERT INTO server_moderation (server_id,user_id,banned_at,timeout_until)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT (server_id,user_id) DO UPDATE SET
                          banned_at = excluded.banned_at, timeout_until = excluded.timeout_until
                        """)
                .params(
                        serverId,
                        target,
                        state.banned() ? Timestamp.from(now) : null,
                        state.timeoutUntil() == null ? null : Timestamp.from(state.timeoutUntil()))
                .update();
    }
}
