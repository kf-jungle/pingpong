package com.pingpong.api.server;

import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.UserResponse;
import com.pingpong.api.room.RoomLimits;
import java.util.List;
import java.util.Locale;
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
        var channels =
                jdbc.sql(
                                """
                                SELECT channel_id, category_id, name, type FROM channels
                                WHERE server_id = :server ORDER BY created_at, channel_id
                                """)
                        .param("server", serverId)
                        .query((row, index) ->
                                channel(
                                        row.getString("channel_id"),
                                        row.getString("category_id"),
                                        row.getString("name"),
                                        ChannelType.valueOf(
                                                row.getString("type").toUpperCase(Locale.ROOT))))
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
                server, server.ownerUserId().equals(userId), categories, channels, members);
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

    // 음성 채널 입장이 아직 없어 들어와 있는 사람은 항상 없다.
    private static ChannelResponse channel(
            String channelId, @Nullable String categoryId, String name, ChannelType type) {
        var voice = type == ChannelType.VOICE;
        return new ChannelResponse(
                channelId, categoryId, name, type, voice ? 0 : null, voice ? List.of() : null);
    }

    /** 서버, 카테고리, 채널 이름은 방 이름과 같은 규칙을 쓴다. */
    private static String validName(String value) {
        if (Names.invalid(value, RoomLimits.MAX_NAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return Names.trim(value);
    }
}
