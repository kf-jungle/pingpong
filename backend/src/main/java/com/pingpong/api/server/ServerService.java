package com.pingpong.api.server;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.UserResponse;
import com.pingpong.api.room.RoomLimits;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 서버와 그 안의 카테고리, 채널 구성. 볼 수 있는지와 소유자인지는 server_member_access 뷰로 판정한다. */
@Service
class ServerService {
    private final JdbcClient jdbc;

    ServerService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    ServerResponse create(String userId, CreateServerRequest request) {
        var name = validName(request.name());
        var serverId =
                jdbc.sql(
                                """
                                INSERT INTO servers (name, owner_user_id) VALUES (:name, :user)
                                RETURNING server_id
                                """)
                        .param("name", name)
                        .param("user", userId)
                        .query(String.class)
                        .single();
        // 주인도 명단에 있어야 커밋된다.
        jdbc.sql("INSERT INTO server_members (server_id, user_id) VALUES (:server, :user)")
                .param("server", serverId)
                .param("user", userId)
                .update();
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
        return new ServerResponse(serverId, name, userId);
    }

    List<ServerResponse> list(String userId) {
        return jdbc.sql(
                        """
                        SELECT s.server_id, s.name, s.owner_user_id
                        FROM servers s JOIN server_members m USING (server_id)
                        WHERE m.user_id = :user
                        ORDER BY m.joined_at, s.server_id
                        """)
                .param("user", userId)
                .query(ServerResponse.class)
                .list();
    }

    // 읽는 사이에 채널이 생겨도 응답 전체가 같은 시점을 보게 한다.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ServerDetailResponse get(String userId, String serverId) {
        var server =
                jdbc.sql(
                                """
                                SELECT s.server_id, s.name, s.owner_user_id
                                FROM servers s JOIN server_member_access a USING (server_id)
                                WHERE a.server_id = :server AND a.user_id = :user
                                """)
                        .param("server", serverId)
                        .param("user", userId)
                        .query(ServerResponse.class)
                        .optional()
                        // 없는 서버도 같은 오류를 주어 있는지 알리지 않는다.
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        var categories =
                jdbc.sql(
                                """
                                SELECT category_id, name FROM channel_categories
                                WHERE server_id = :server ORDER BY created_at, category_id
                                """)
                        .param("server", serverId)
                        .query(CategoryResponse.class)
                        .list();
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
        var channels =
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
                server, server.ownerUserId().equals(userId), categories, channels, members, true);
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
}
