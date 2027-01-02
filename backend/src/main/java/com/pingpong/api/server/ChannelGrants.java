package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerAccess;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** 서버 채널의 동작별 예외를 저장하고 현재 회원에게 해당하는 규칙만 읽는다. */
@Repository
class ChannelGrants {
    enum Action {
        READ,
        WRITE,
        CONNECT,
        SPEAK
    }

    enum Audience {
        EVERYONE,
        ADMIN,
        ROLE,
        USER
    }

    record Grant(Action action, Audience audience, String targetId, boolean allowed) {
        Grant {
            Objects.requireNonNull(action);
            Objects.requireNonNull(audience);
            // 역할·회원 ID 누락을 전체 공개로 해석하지 않는다.
            if (audience == Audience.EVERYONE || audience == Audience.ADMIN
                    ? targetId != null
                    : targetId == null || targetId.isBlank()) {
                throw new IllegalArgumentException("권한 대상과 ID가 일치하지 않습니다.");
            }
        }
    }

    record Settings(boolean configured, boolean privateChannel, Set<Grant> grants) {}

    record Membership(
            String serverId,
            String channelType,
            boolean owner,
            boolean timedOut,
            Settings settings) {
        // 현재 회원에게 해당하는 규칙만 입력된다. 겸임한 역할끼리는 순서와 관계없이 허용이 이긴다.
        boolean allows(Action action) {
            if (timedOut && (action == Action.WRITE || action == Action.SPEAK)) return false;
            if (owner) return true;
            // 서로 다른 역할에서 읽기와 쓰기를 받을 수 있으므로 각각 합산한 뒤 결합한다.
            return (action != Action.WRITE || permits(Action.READ)) && permits(action);
        }

        private boolean permits(Action action) {
            if (!settings.configured()) {
                return switch (action) {
                    case READ -> true;
                    case WRITE -> !channelType.equals("announcement");
                    // 음성 기본 정책은 아직 연결하지 않는다.
                    case CONNECT, SPEAK -> false;
                };
            }
            boolean everyone = false;
            Boolean role = null;
            for (var grant : settings.grants()) {
                if (grant.action() != action) continue;
                switch (grant.audience()) {
                    case USER -> {
                        return grant.allowed();
                    }
                    case ROLE, ADMIN -> role = Boolean.TRUE.equals(role) || grant.allowed();
                    case EVERYONE -> everyone = !settings.privateChannel() && grant.allowed();
                }
            }
            return role != null ? role : everyone;
        }
    }

    private final JdbcClient jdbc;
    private final ServerAccess access;

    ChannelGrants(JdbcClient jdbc, ServerAccess access) {
        this.access = access;
        this.jdbc = jdbc;
    }

    /** 미배정 역할과 다른 개인의 설정까지 포함하므로 소유자만 조회한다. */
    Settings all(String actor, String serverId, String channelId) {
        return jdbc.sql(
                        """
                        SELECT c.channel_id AS entry, p.channel_id IS NOT NULL AS configured, p.is_private,
                               g.action, g.role_id, g.user_id, g.administrator, g.allowed
                        FROM channels c
                        JOIN servers s ON s.server_id = c.server_id AND s.owner_user_id = ?
                        LEFT JOIN channel_permission_settings p ON p.channel_id = c.channel_id
                        LEFT JOIN channel_permission_grants g ON g.channel_id = p.channel_id
                        WHERE c.server_id = ? AND c.channel_id = ?
                          AND (p.channel_id IS NULL OR p.server_id = c.server_id)
                        """)
                .params(actor, serverId, channelId)
                .query(rs -> {
                    if (!rs.next()) throw new ApiException(ErrorCode.FORBIDDEN);
                    return readSettings(rs);
                });
    }

    /** 빈 목록도 명시적인 설정이다. 공개 범위 변경은 소유자의 교체 요청에서만 받는다. */
    @Transactional
    void replace(
            String actor,
            String serverId,
            String channelId,
            boolean privateChannel,
            Set<Grant> grants) {
        lockForUpdate(actor, serverId, channelId);
        if (privateChannel
                && grants.stream()
                        .anyMatch(g -> g.audience() == Audience.EVERYONE && g.allowed())) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        deleteRules(serverId, channelId);
        jdbc.sql(
                        """
                        INSERT INTO channel_permission_settings (server_id, channel_id, is_private) VALUES (?, ?, ?)
                        ON CONFLICT (channel_id) DO UPDATE SET is_private = EXCLUDED.is_private
                        """)
                .params(serverId, channelId, privateChannel)
                .update();
        for (var grant : grants) {
            jdbc.sql(
                            """
                            INSERT INTO channel_permission_grants (server_id, channel_id, action, role_id, user_id, administrator, allowed)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """)
                    .params(
                            serverId,
                            channelId,
                            grant.action().name().toLowerCase(Locale.ROOT),
                            grant.audience() == Audience.ROLE ? grant.targetId() : null,
                            grant.audience() == Audience.USER ? grant.targetId() : null,
                            grant.audience() == Audience.ADMIN,
                            grant.allowed())
                    .update();
        }
    }

    /** 초기화가 공개 전환으로 이어지지 않도록 잠금을 얻은 뒤 현재 공개 범위를 확인한다. */
    @Transactional
    void reset(String actor, String serverId, String channelId) {
        lockForUpdate(actor, serverId, channelId);
        deleteRules(serverId, channelId);
        jdbc.sql(
                        "DELETE FROM channel_permission_settings WHERE server_id = ? AND channel_id = ? AND NOT is_private")
                .params(serverId, channelId)
                .update();
    }

    private void deleteRules(String serverId, String channelId) {
        jdbc.sql("DELETE FROM channel_permission_grants WHERE server_id = ? AND channel_id = ?")
                .params(serverId, channelId)
                .update();
    }

    record Owned(String serverId, String type) {}

    /** 소유자가 권한을 정할 수 있는 채널. 음성 채널은 읽을 수 있으면 들어갈 수 있다. */
    Owned owned(String actor, String channelId) {
        return jdbc.sql(
                        """
                        SELECT c.server_id, c.type FROM channels c JOIN servers s ON s.server_id=c.server_id
                        WHERE c.channel_id=? AND s.owner_user_id=?
                          AND c.type IN ('text','announcement','voice')
                        """)
                .params(channelId, actor)
                .query(Owned.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    // 대상이 저장 중 사라지지 않도록 외래 키가 가리킬 행만 잠근다.
    // 대상 수와 관계없이 종류별로 배열 하나를 바인딩한다.
    void checkTargets(String server, Set<Grant> rules) {
        var roles = new HashSet<String>();
        var users = new HashSet<String>();
        for (var rule : rules) {
            if (rule.audience() == Audience.ROLE) roles.add(rule.targetId());
            if (rule.audience() == Audience.USER) users.add(rule.targetId());
        }
        if (!roles.isEmpty()
                && jdbc.sql(
                                        """
                                        SELECT role_id FROM server_custom_roles
                                        WHERE server_id=:server AND role_id = ANY(:ids) ORDER BY role_id FOR KEY SHARE
                                        """)
                                .param("server", server)
                                .param("ids", new SqlArrayValue("text", roles.toArray()))
                                .query(String.class)
                                .list()
                                .size()
                        != roles.size()) throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (!users.isEmpty()
                && jdbc.sql(
                                        """
                                        SELECT user_id FROM server_member_access
                                        WHERE server_id=:server AND user_id = ANY(:ids) ORDER BY user_id
                                        """)
                                .param("server", server)
                                .param("ids", new SqlArrayValue("text", users.toArray()))
                                .query(String.class)
                                .list()
                                .size()
                        != users.size()) throw new ApiException(ErrorCode.INVALID_REQUEST);
    }

    void lockForUpdate(String actor, String serverId, String channelId) {
        // 역할 삭제와 잠금 순서를 맞춘다. 채널을 참조하는 외래 키 검사는 막지 않는다.
        access.holdPermissions(serverId);
        if (jdbc.sql(
                        """
                        SELECT 1 FROM channels c
                        JOIN servers s ON s.server_id = c.server_id
                        LEFT JOIN channel_permission_settings p ON p.channel_id = c.channel_id
                        WHERE c.server_id = ? AND c.channel_id = ? AND s.owner_user_id = ?
                          AND (p.channel_id IS NULL OR p.server_id = c.server_id)
                        FOR NO KEY UPDATE OF c
                        """)
                .params(serverId, channelId, actor)
                .query(Integer.class)
                .optional()
                .isEmpty()) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    // 한 회원의 단건과 목록, 여러 회원의 짝이 동일한 멤버십·역할·개인 설정을 읽는다. DM은 단건 검사에서만 다룬다.
    private static final String MEMBER_RULES = memberRules("channels c", "c.channel_id", ":member");

    /** entry가 같은 행은 한 회원이 한 채널에서 받는 규칙이다. 결과를 entry 순으로 정렬해 읽는다. */
    private static String memberRules(String source, String entry, String member) {
        return """
        SELECT %2$s AS entry, c.channel_id, c.server_id, c.type, m.owner,
               coalesce(m.timeout_until > statement_timestamp(), false) AS timed_out,
               p.channel_id IS NOT NULL AS configured, p.is_private,
               g.action, g.role_id, g.user_id, g.administrator, g.allowed
        FROM %1$s
        LEFT JOIN server_member_access m ON m.server_id = c.server_id AND m.user_id = %3$s
        LEFT JOIN dm_members d ON c.server_id IS NULL AND d.channel_id = c.channel_id AND d.user_id = %3$s
        LEFT JOIN channel_permission_settings p ON p.channel_id = c.channel_id
        LEFT JOIN channel_permission_grants g ON g.channel_id = p.channel_id AND (
            (g.role_id IS NULL AND g.user_id IS NULL AND (NOT g.administrator OR m.administrator))
            OR g.user_id = m.user_id OR EXISTS (
                SELECT 1 FROM server_custom_role_assignments a
                WHERE a.server_id = m.server_id AND a.user_id = m.user_id AND a.role_id = g.role_id
            )
        )
        WHERE (p.channel_id IS NULL OR p.server_id = c.server_id)
        """
                .formatted(source, entry, member);
    }

    Optional<Membership> membership(String channelId, String userId) {
        return jdbc.sql(
                        MEMBER_RULES
                                + """
                                AND c.channel_id = :channel
                                AND (m.user_id IS NOT NULL OR d.user_id IS NOT NULL OR c.type = 'direct')
                                """)
                .param("channel", channelId)
                .param("member", userId)
                .query(rs -> {
                    if (!rs.next()) return Optional.empty();
                    return Optional.of(readMembership(rs));
                });
    }

    Map<String, Boolean> readableInServer(String userId, String serverId) {
        return readable(
                jdbc.sql(
                                MEMBER_RULES
                                        + """
                                        AND m.user_id IS NOT NULL AND c.server_id = :server
                                        ORDER BY c.channel_id
                                        """)
                        .param("server", serverId)
                        .param("member", userId));
    }

    /** 회원과 채널의 짝 가운데 읽을 수 있는 것만 돌려준다. 짝의 수와 관계없이 한 번 조회한다. */
    Set<ChannelAccess.Seat> readableSeats(List<ChannelAccess.Seat> seats) {
        return jdbc.sql(
                        memberRules(
                                        """
                                        unnest(:members, :channels) WITH ORDINALITY AS t(member_id, channel_id, n)
                                        JOIN channels c ON c.channel_id = t.channel_id
                                        """,
                                        "t.n",
                                        "t.member_id")
                                + " AND m.user_id IS NOT NULL ORDER BY t.n")
                .param("members", ids(seats, ChannelAccess.Seat::userId))
                .param("channels", ids(seats, ChannelAccess.Seat::channelId))
                .query(rs -> {
                    Set<ChannelAccess.Seat> readable = new HashSet<>();
                    if (rs.next()) {
                        do {
                            var seat = seats.get(rs.getInt("entry") - 1);
                            if (readMembership(rs).allows(Action.READ)) readable.add(seat);
                        } while (!rs.isAfterLast());
                    }
                    return readable;
                });
    }

    private static SqlArrayValue ids(
            List<ChannelAccess.Seat> seats, Function<ChannelAccess.Seat, String> id) {
        return new SqlArrayValue("text", seats.stream().map(id).toArray());
    }

    Map<String, Boolean> readableTextChannels(String userId) {
        return readable(
                jdbc.sql(
                                MEMBER_RULES
                                        + """
                                        AND m.user_id IS NOT NULL AND c.type IN ('text', 'announcement')
                                        ORDER BY c.channel_id
                                        """)
                        .param("member", userId));
    }

    private static Map<String, Boolean> readable(JdbcClient.StatementSpec query) {
        return query.query(rs -> {
            Map<String, Boolean> channels = new HashMap<>();
            if (rs.next()) {
                do {
                    var id = rs.getString("channel_id");
                    var member = readMembership(rs);
                    if (member.allows(Action.READ)) {
                        channels.put(id, member.allows(Action.WRITE));
                    }
                } while (!rs.isAfterLast());
            }
            return Map.copyOf(channels);
        });
    }

    private static Membership readMembership(ResultSet rs) throws SQLException {
        return new Membership(
                rs.getString("server_id"),
                rs.getString("type"),
                rs.getBoolean("owner"),
                rs.getBoolean("timed_out"),
                readSettings(rs));
    }

    // 같은 entry의 모든 규칙을 모은 뒤 다음 entry의 첫 행 또는 결과 끝에서 멈춘다.
    private static Settings readSettings(ResultSet rs) throws SQLException {
        String entry = rs.getString("entry");
        boolean privateChannel = rs.getBoolean("is_private");
        boolean configured = rs.getBoolean("configured");
        Set<Grant> grants = new HashSet<>();
        do {
            String action = rs.getString("action");
            if (action == null) continue;
            String role = rs.getString("role_id");
            String user = rs.getString("user_id");
            Audience audience =
                    rs.getBoolean("administrator")
                            ? Audience.ADMIN
                            : role != null
                                    ? Audience.ROLE
                                    : user != null ? Audience.USER : Audience.EVERYONE;
            grants.add(
                    new Grant(
                            Action.valueOf(action.toUpperCase(Locale.ROOT)),
                            audience,
                            role != null ? role : user,
                            rs.getBoolean("allowed")));
        } while (rs.next() && entry.equals(rs.getString("entry")));
        return new Settings(configured, privateChannel, Set.copyOf(grants));
    }
}
