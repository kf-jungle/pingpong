package com.pingpong.api.server;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.game.Games;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.profile.UserResponse;
import com.pingpong.api.room.ChannelCalls;
import com.pingpong.api.room.RoomLimits;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 서버와 그 안의 카테고리, 채널 구성. 볼 수 있는지와 소유자인지는 server_member_access 뷰로 판정한다. */
@Service
class ServerService {
    /** 한 번에 보여 줄 공개 서버 수. 더 찾으려면 이름이나 게임으로 좁힌다. */
    static final int MAX_DISCOVERED = 50;

    // Visibility 이름으로 읽도록 공개 범위를 대문자로 바꾼다.
    private static final String SERVER_COLUMNS =
            " s.server_id, s.name, s.owner_user_id, s.game, upper(s.visibility) AS visibility,"
                    + " s.members_can_invite ";

    private final JdbcClient jdbc;
    private final ServerAccess access;
    private final ChannelAccess channelAccess;
    private final ChannelCalls calls;
    private final ServerOnboardingService onboarding;
    private final ApplicationEventPublisher events;

    ServerService(
            JdbcClient jdbc,
            ServerAccess access,
            ChannelAccess channelAccess,
            ChannelCalls calls,
            ServerOnboardingService onboarding,
            ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.access = access;
        this.channelAccess = channelAccess;
        this.calls = calls;
        this.onboarding = onboarding;
        this.events = events;
    }

    @Transactional
    ServerResponse create(String userId, CreateServerRequest request) {
        var server = insertServer(userId, validName(request.name()));
        var serverId = server.serverId();
        if (request.template() != null) {
            for (var group : request.template().groups()) {
                var categoryId =
                        group.category() == null
                                ? null
                                : insertCategory(serverId, group.category()).categoryId();
                for (var channel : group.channels()) {
                    insertChannel(serverId, categoryId, channel.name(), channel.type());
                }
            }
        }
        return server;
    }

    /**
     * 카테고리와 채널 구성만 새 서버로 옮긴다. 대화, 멤버, 초대, 역할은 원본에만 남는다.
     *
     * <p>옮기는 사이에 원본의 채널이 바뀌어도 한 시점의 구성을 복사한다.
     */
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    ServerResponse copy(String userId, String sourceId, CopyServerRequest request) {
        requireOwner(userId, sourceId);
        var server = insertServer(userId, validName(request.name()));
        var serverId = server.serverId();
        var copies = new HashMap<String, String>();
        for (var category : categories(sourceId)) {
            copies.put(
                    category.categoryId(), insertCategory(serverId, category.name()).categoryId());
        }
        record Source(
                @Nullable String categoryId, String name, String type, boolean privateChannel) {}
        var channels =
                jdbc.sql(
                                """
                                SELECT c.category_id, c.name, c.type,
                                       coalesce(p.is_private, false) AS private_channel
                                FROM channels c
                                LEFT JOIN channel_permission_settings p USING (channel_id)
                                WHERE c.server_id = :server ORDER BY c.created_at, c.channel_id
                                """)
                        .param("server", sourceId)
                        .query(Source.class)
                        .list();
        for (var channel : channels) {
            var copied =
                    insertChannel(
                            serverId,
                            copies.get(channel.categoryId()),
                            channel.name(),
                            ChannelType.valueOf(channel.type().toUpperCase(Locale.ROOT)));
            // 허용한 역할과 멤버는 복사하지 않으므로 소유자만 본다.
            if (channel.privateChannel()) {
                jdbc.sql(
                                """
                                INSERT INTO channel_permission_settings (server_id, channel_id, is_private)
                                VALUES (:server, :channel, true)
                                """)
                        .param("server", serverId)
                        .param("channel", copied.channelId())
                        .update();
            }
        }
        return server;
    }

    private ServerResponse insertServer(String userId, String name) {
        var server =
                jdbc.sql(
                                "INSERT INTO servers AS s (name, owner_user_id) VALUES (:name, :user) RETURNING"
                                        + SERVER_COLUMNS)
                        .param("name", name)
                        .param("user", userId)
                        .query(ServerResponse.class)
                        .single();
        // 주인도 명단에 있어야 커밋된다.
        jdbc.sql("INSERT INTO server_members (server_id, user_id) VALUES (:server, :user)")
                .param("server", server.serverId())
                .param("user", userId)
                .update();
        return server;
    }

    private List<CategoryResponse> categories(String serverId) {
        return jdbc.sql(
                        """
                        SELECT category_id, name FROM channel_categories
                        WHERE server_id = :server ORDER BY created_at, category_id
                        """)
                .param("server", serverId)
                .query(CategoryResponse.class)
                .list();
    }

    /** 보낸 값만 바꾼다. 비공개로 바꿔도 이미 들어온 멤버는 남는다. */
    @Transactional
    ServerResponse update(String userId, String serverId, UpdateServerRequest request) {
        requireOwner(userId, serverId);
        var visibility = request.visibility();
        return jdbc.sql(
                        """
                        UPDATE servers s SET
                            name = coalesce(CAST(:name AS text), s.name),
                            game = CASE WHEN :changesGame THEN CAST(:game AS text) ELSE s.game END,
                            visibility = coalesce(CAST(:visibility AS text), s.visibility),
                            members_can_invite =
                                coalesce(CAST(:membersCanInvite AS boolean), s.members_can_invite)
                        WHERE s.server_id = :server
                        RETURNING
                        """
                                + SERVER_COLUMNS)
                .param("name", request.name())
                .param("changesGame", request.changesGame())
                .param("game", request.game())
                .param(
                        "visibility",
                        visibility == null ? null : visibility.name().toLowerCase(Locale.ROOT))
                .param("membersCanInvite", request.membersCanInvite())
                .param("server", serverId)
                .query(ServerResponse.class)
                .single();
    }

    /** 공개 서버를 찾는다. 공식 서버가 먼저, 그다음은 멤버가 많은 순서다. */
    List<DiscoverServerResponse> discover(
            @Nullable String q, @Nullable String game, @Nullable Boolean official) {
        var name = q == null ? "" : Names.trim(q);
        // PostgreSQL 문자열에는 NUL 을 넣을 수 없다.
        if (name.indexOf('\0') >= 0 || (game != null && !Games.supports(game, null))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return jdbc.sql(
                        """
                        SELECT s.server_id, s.name, s.game, s.rules, s.rules_version,
                               o.account_type = 'business' AS official,
                               (SELECT count(*) FROM server_member_access m
                                WHERE m.server_id = s.server_id) AS member_count,
                               ARRAY(SELECT u.speak_lang
                                     FROM server_member_access m JOIN users u USING (user_id)
                                     WHERE m.server_id = s.server_id AND u.speak_lang IS NOT NULL
                                     GROUP BY u.speak_lang
                                     ORDER BY count(*) DESC, u.speak_lang) AS langs
                        FROM servers s JOIN users o ON o.user_id = s.owner_user_id
                        WHERE s.visibility = 'public'
                          AND strpos(lower(s.name), lower(:name)) > 0
                          AND (CAST(:game AS text) IS NULL OR s.game = :game)
                          AND (CAST(:official AS boolean) IS NULL
                               OR (o.account_type = 'business') = :official)
                        ORDER BY official DESC, member_count DESC, s.created_at, s.server_id
                        LIMIT :limit
                        """)
                .param("name", name)
                .param("game", game)
                .param("official", official)
                .param("limit", MAX_DISCOVERED)
                .query((row, index) ->
                        new DiscoverServerResponse(
                                row.getString("server_id"),
                                row.getString("name"),
                                row.getString("game"),
                                Visibility.PUBLIC,
                                row.getBoolean("official"),
                                row.getInt("member_count"),
                                Arrays.stream((String[]) row.getArray("langs").getArray())
                                        .map(lang -> Lang.valueOf(lang.toUpperCase(Locale.ROOT)))
                                        .toList(),
                                row.getString("rules"),
                                row.getInt("rules_version")))
                .list();
    }

    /** 초대 없이 공개 서버에 들어간다. 비공개 서버는 없는 서버와 똑같이 답해 있는지 알리지 않는다. */
    @Transactional
    Joined join(String userId, String serverId, @Nullable Integer rulesVersion) {
        // 비공개로 바꾸는 요청과 겹치면 그 요청이 끝난 뒤의 공개 범위로 판단한다.
        jdbc.sql(
                        """
                        SELECT visibility = 'public' FROM servers WHERE server_id = :server FOR SHARE
                        """)
                .param("server", serverId)
                .query(Boolean.class)
                .optional()
                .filter(open -> open)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        return admit(userId, serverId, rulesVersion);
    }

    /**
     * 초대 링크와 공개 서버 가입이 함께 쓴다. 들어올 수 있는지는 부르는 쪽이 같은 트랜잭션에서 먼저 확인한다.
     *
     * <p>규칙이 있으면 지금 규칙의 번호를 보낸 사람만 받고 동의한 번호와 시각을 남긴다. 부르는 쪽이 서버 행을 잠가 확인하는 사이 규칙이 바뀌지 않는다. 이미 들어온
     * 멤버에게는 다시 묻지 않는다.
     */
    Joined admit(String userId, String serverId, @Nullable Integer rulesVersion) {
        // 서버 행의 공유 잠금을 얻은 뒤 새 쿼리로 확인한다. 차단 중에도 역할 보존을 위해 멤버 행은 남는다.
        if (jdbc.sql(
                        "SELECT 1 FROM server_moderation WHERE server_id=? AND user_id=? AND banned_at IS NOT NULL")
                .params(serverId, userId)
                .query(Integer.class)
                .optional()
                .isPresent()) throw new ApiException(ErrorCode.SERVER_BANNED);
        boolean created =
                jdbc.sql(
                                        """
                                        INSERT INTO server_members (server_id, user_id, seen_rules_version,
                                            agreed_rules_version, agreed_rules_at)
                                        SELECT server_id, :user, rules_version,
                                            CASE WHEN rules IS NOT NULL THEN rules_version END,
                                            CASE WHEN rules IS NOT NULL THEN clock_timestamp() END
                                        FROM servers
                                        WHERE server_id = :server
                                          AND (rules IS NULL OR rules_version = CAST(:version AS integer))
                                        ON CONFLICT DO NOTHING
                                        """)
                                .param("server", serverId)
                                .param("user", userId)
                                .param("version", rulesVersion)
                                .update()
                        == 1;
        if (!created) requireMember(userId, serverId);
        if (created) events.publishEvent(new MemberJoined(serverId, userId));
        var server =
                jdbc.sql("SELECT" + SERVER_COLUMNS + "FROM servers s WHERE s.server_id = :server")
                        .param("server", serverId)
                        .query(ServerResponse.class)
                        .single();
        return new Joined(server, created);
    }

    /** 차단해도 역할을 되돌리려고 멤버 정보는 남긴다. 정보가 있는데 server_member_access에 없으면 차단된 사람이다. */
    private void requireMember(String userId, String serverId) {
        boolean allowed =
                jdbc.sql(
                                """
                                SELECT EXISTS (
                                    SELECT 1 FROM server_member_access a
                                    WHERE a.server_id = m.server_id AND a.user_id = m.user_id
                                )
                                FROM server_members m
                                WHERE m.server_id = :server AND m.user_id = :user
                                """)
                        .param("server", serverId)
                        .param("user", userId)
                        .query(Boolean.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.SERVER_RULES_NOT_AGREED));
        if (!allowed) throw new ApiException(ErrorCode.SERVER_BANNED);
    }

    List<ServerResponse> list(String userId) {
        return jdbc.sql(
                        "SELECT"
                                + SERVER_COLUMNS
                                + """
                                FROM servers s JOIN server_members m USING (server_id)
                                JOIN server_member_access a USING (server_id, user_id)
                                WHERE m.user_id = :user
                                ORDER BY m.joined_at, s.server_id
                                """)
                .param("user", userId)
                .query(ServerResponse.class)
                .list();
    }

    /** 읽을 수 없는 채널은 이름, 통화 명단, 모집 글까지 모두 뺀다. 읽는 사이에 채널이 생겨도 응답 전체가 같은 시점을 보게 한다. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ServerDetailResponse get(String userId, String serverId) {
        var server =
                jdbc.sql(
                                "SELECT"
                                        + SERVER_COLUMNS
                                        + """
                                        FROM servers s JOIN server_member_access a USING (server_id)
                                        WHERE a.server_id = :server AND a.user_id = :user
                                        """)
                        .param("server", serverId)
                        .param("user", userId)
                        .query(ServerResponse.class)
                        .optional()
                        // 없는 서버도 같은 오류를 주어 있는지 알리지 않는다.
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        var categories = categories(serverId);
        // 같은 읽기 트랜잭션에서 서버 전체 명단을 한 번에 읽는다. 미접속자는 정원과 언어에만 포함한다.
        record Seat(String channelId, int number, String nickname, Lang lang, boolean connected) {}
        var seats =
                jdbc
                        .sql(
                                """
                                SELECT c.channel_id,p.number,p.nickname,p.speak_lang,
                                       (p.livekit_sid IS NOT NULL AND p.reconnect_deadline_at IS NULL
                                         AND (p.resume_until IS NULL OR p.resume_until <= now())) AS connected
                                FROM channels c JOIN rooms r ON r.voice_channel_id=c.channel_id
                                JOIN participants p USING(room_id)
                                WHERE c.server_id=? AND c.type='voice' AND p.left_at IS NULL
                                ORDER BY c.channel_id, p.number
                                """)
                        .param(serverId)
                        .query((row, n) ->
                                new Seat(
                                        row.getString("channel_id"),
                                        row.getInt("number"),
                                        row.getString("nickname"),
                                        Lang.valueOf(
                                                row.getString("speak_lang")
                                                        .toUpperCase(Locale.ROOT)),
                                        row.getBoolean("connected")))
                        .list()
                        .stream()
                        .collect(Collectors.groupingBy(Seat::channelId));
        var all =
                jdbc.sql(
                                """
                                SELECT c.channel_id,c.category_id,c.name,c.type,r.room_id,coalesce(r.recruitment_game,r.game) AS game,r.capacity,
                                       r.recruitment_title,
                                       EXISTS(SELECT 1 FROM participants x WHERE x.room_id=r.room_id
                                           AND x.user_id=:viewer AND x.removed) AS removed
                                FROM channels c LEFT JOIN rooms r ON c.channel_id=r.voice_channel_id
                                WHERE c.server_id=:server ORDER BY c.created_at,c.channel_id
                                """)
                        .param("server", serverId)
                        .param("viewer", userId)
                        .query((row, index) -> {
                            var id = row.getString("channel_id");
                            var category = row.getString("category_id");
                            var name = row.getString("name");
                            var type =
                                    ChannelType.valueOf(
                                            row.getString("type").toUpperCase(Locale.ROOT));
                            var roomId = row.getString("room_id");
                            if (roomId == null || type != ChannelType.VOICE)
                                return channel(id, category, name, type);
                            var occupants = seats.getOrDefault(id, List.of());
                            boolean removed = row.getBoolean("removed");
                            var speakers =
                                    occupants.stream()
                                            .filter(p -> !removed && p.connected())
                                            .map(p ->
                                                    new ChannelResponse.Speaker(
                                                            p.number(), p.nickname(), p.lang()))
                                            .toList();
                            var room =
                                    new ChannelResponse.VoiceRoom(
                                            roomId,
                                            row.getString("game"),
                                            row.getObject("capacity", Integer.class),
                                            removed ? null : row.getString("recruitment_title"),
                                            speakers,
                                            removed);
                            return new ChannelResponse(
                                    id,
                                    category,
                                    name,
                                    type,
                                    occupants.size(),
                                    occupants.stream().map(Seat::lang).distinct().toList(),
                                    room);
                        })
                        .list();
        var readable = channelAccess.readableChannels(userId, serverId).keySet();
        var channels = all.stream().filter(c -> readable.contains(c.channelId())).toList();
        // 채널이 모두 가려진 카테고리는 이름도 빼고, 원래 빈 카테고리는 그대로 보여 준다.
        var hidden = categoryIds(all);
        hidden.removeAll(categoryIds(channels));
        var members =
                jdbc.sql(
                                """
                                SELECT u.user_id, u.nickname, u.tag
                                FROM server_member_access a JOIN users u USING (user_id)
                                WHERE a.server_id = :server
                                ORDER BY a.owner DESC, u.user_id
                                """)
                        .param("server", serverId)
                        // 프로필 사진과 활동 상태는 아직 저장하는 곳이 없다.
                        .query((row, index) ->
                                new UserResponse(
                                        row.getString("user_id"),
                                        row.getString("nickname"),
                                        row.getString("tag"),
                                        null,
                                        null,
                                        null))
                        .list();
        return new ServerDetailResponse(
                server,
                server.ownerUserId().equals(userId),
                access.canManageChannels(userId, serverId),
                categories.stream().filter(c -> !hidden.contains(c.categoryId())).toList(),
                channels,
                members,
                true,
                onboarding.get(userId, serverId));
    }

    private static Set<String> categoryIds(List<ChannelResponse> channels) {
        return channels.stream()
                .map(ChannelResponse::categoryId)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(HashSet::new));
    }

    @Transactional
    CategoryResponse createCategory(String userId, String serverId, CreateCategoryRequest request) {
        requireOwner(userId, serverId);
        return insertCategory(serverId, validName(request.name()));
    }

    @Transactional
    ChannelResponse createChannel(String userId, String serverId, CreateChannelRequest request) {
        requireOwner(userId, serverId);
        var name = validName(request.name());
        if (request.categoryId() != null && !hasCategory(serverId, request.categoryId())) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        return insertChannel(serverId, request.categoryId(), name, request.type());
    }

    @Transactional
    UpdateChannelResponse renameChannel(
            String userId, String channelId, UpdateChannelRequest request) {
        access.holdChannelPermissions(channelId);
        lockManagedChannel(userId, channelId);
        var name = validName(request.name());
        jdbc.sql("UPDATE channels SET name = :name WHERE channel_id = :channel")
                .param("name", name)
                .param("channel", channelId)
                .update();
        calls.rename(channelId, name);
        return new UpdateChannelResponse(channelId, name);
    }

    /** 통화 중이면 모두 내보내고 지운다. 글, 알림과 권한 설정은 외래 키가 함께 지운다. */
    @Transactional
    void deleteChannel(String userId, String channelId) {
        access.lockChannelServer(channelId);
        lockManagedChannel(userId, channelId);
        calls.end(channelId);
        jdbc.sql("DELETE FROM channels WHERE channel_id = :channel")
                .param("channel", channelId)
                .update();
    }

    // 관리 권한이 있어도 볼 수 없는 채널은 고치지 못한다. 서버 행을 먼저 잠그고 부르면 권한 변경이나 입장이 끝난 뒤의 상태로 확인한다.
    private void lockManagedChannel(String userId, String channelId) {
        jdbc.sql("SELECT 1 FROM channels WHERE channel_id = :channel FOR UPDATE")
                .param("channel", channelId)
                .query(Integer.class)
                .optional();
        access.requireManageChannel(userId, channelId);
        channelAccess.require(userId, channelId, ChannelPermission.READ);
    }

    // 기존 채널 관리는 관리자도 하지만 새로 만드는 일은 소유자만 한다.
    private void requireOwner(String userId, String serverId) {
        jdbc.sql(
                        """
                        SELECT owner FROM server_member_access
                        WHERE server_id = :server AND user_id = :user
                        """)
                .param("server", serverId)
                .param("user", userId)
                .query(Boolean.class)
                .optional()
                .filter(owner -> owner)
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    private boolean hasCategory(String serverId, String categoryId) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM channel_categories
                            WHERE server_id = :server AND category_id = :category
                        )
                        """)
                .param("server", serverId)
                .param("category", categoryId)
                .query(Boolean.class)
                .single();
    }

    // created_at 의 기본값은 트랜잭션을 시작한 시각이라 템플릿으로 한꺼번에 만들면 모두 같다. 만든 순서대로 보이게 실제 시각을 넣는다.
    private CategoryResponse insertCategory(String serverId, String name) {
        return jdbc.sql(
                        """
                        INSERT INTO channel_categories (server_id, name, created_at)
                        VALUES (:server, :name, clock_timestamp())
                        RETURNING category_id, name
                        """)
                .param("server", serverId)
                .param("name", name)
                .query(CategoryResponse.class)
                .single();
    }

    private ChannelResponse insertChannel(
            String serverId, @Nullable String categoryId, String name, ChannelType type) {
        var channelId =
                jdbc.sql(
                                """
                                INSERT INTO channels (server_id, category_id, name, type, created_at)
                                VALUES (:server, :category, :name, :type, clock_timestamp())
                                RETURNING channel_id
                                """)
                        .param("server", serverId)
                        .param("category", categoryId)
                        .param("name", name)
                        .param("type", type.name().toLowerCase(Locale.ROOT))
                        .query(String.class)
                        .single();
        return channel(channelId, categoryId, name, type);
    }

    // 새 채널과 마지막 사람이 나간 채널은 빈 상태로 표시한다.
    private static ChannelResponse channel(
            String channelId, @Nullable String categoryId, String name, ChannelType type) {
        var voice = type == ChannelType.VOICE;
        return new ChannelResponse(
                channelId,
                categoryId,
                name,
                type,
                voice ? 0 : null,
                voice ? List.of() : null,
                null);
    }

    /** 서버, 카테고리, 채널 이름은 방 이름과 같은 규칙을 쓴다. */
    private static String validName(String value) {
        if (Names.invalid(value, RoomLimits.MAX_NAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return Names.trim(value);
    }

    /** 이미 멤버였으면 `created`가 false다. */
    record Joined(ServerResponse server, boolean created) {}
}
