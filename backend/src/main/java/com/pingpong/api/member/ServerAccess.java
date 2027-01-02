package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** 관리 동작 직전에 호출한다. 메시지 읽기·쓰기나 음성 접속을 허용하는 근거로 쓰지 않는다. */
@Service
public class ServerAccess {
    private final JdbcClient jdbc;

    ServerAccess(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 기존 서버 채널 관리 전용이다. 채널 생성은 여전히 소유자 권한이다. */
    public void requireManageChannel(String userId, String channelId) {
        requireAllowed(
                jdbc.sql(
                                """
                                SELECT a.manage_channels
                                FROM channels c
                                JOIN server_management_access a ON a.server_id = c.server_id
                                WHERE c.channel_id = :channel AND a.user_id = :actor
                                """)
                        .param("channel", channelId)
                        .param("actor", userId));
    }

    /** 관리 권한이 있어도 본인과 동급·상위 멤버는 관리할 수 없다. 역할 배정은 소유자 전용이다. */
    public void requireManageMember(String userId, String serverId, String targetId) {
        requireAllowed(
                jdbc.sql(
                                """
                                SELECT a.manage_members AND NOT t.owner AND (
                                    a.owner OR (NOT t.administrator AND (
                                        a.administrator OR t.top_position IS NULL
                                        OR a.top_position < t.top_position
                                    ))
                                )
                                FROM server_management_access a
                                JOIN server_management_access t ON t.server_id = a.server_id
                                WHERE a.server_id = :server AND a.user_id = :actor AND t.user_id = :target
                                """)
                        .param("server", serverId)
                        .param("actor", userId)
                        .param("target", targetId));
    }

    /** 모든 멤버가 초대 링크를 만들고 본다. 소유자가 막은 서버는 소유자, 관리자, 초대하기가 켜진 역할을 맡은 멤버만 한다. */
    public boolean canInvite(String userId, String serverId) {
        return allowed(
                jdbc.sql(
                                """
                                SELECT create_invites FROM server_management_access
                                WHERE server_id = :server AND user_id = :actor
                                """)
                        .param("server", serverId)
                        .param("actor", userId));
    }

    /** 기존 채널의 이름을 바꾸거나 지울 수 있는지. 볼 수 있는 채널인지는 따로 확인한다. */
    public boolean canManageChannels(String userId, String serverId) {
        return allowed(
                jdbc.sql(
                                """
                                SELECT manage_channels FROM server_management_access
                                WHERE server_id = :server AND user_id = :actor
                                """)
                        .param("server", serverId)
                        .param("actor", userId));
    }

    public void requireInvite(String userId, String serverId) {
        if (!canInvite(userId, serverId)) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    /** 소유자, 관리자, 용어집 관리가 켜진 역할을 맡은 멤버가 서버 용어집을 저장하고 지운다. */
    public void requireManageGlossary(String userId, String serverId) {
        requireAllowed(
                jdbc.sql(
                                """
                                SELECT manage_glossary FROM server_management_access
                                WHERE server_id = :server AND user_id = :actor
                                """)
                        .param("server", serverId)
                        .param("actor", userId));
    }

    /** 권한을 확인한 뒤 저장할 때까지 역할 변경을 기다리게 한다. 역할 변경 중이면 끝난 뒤의 권한으로 확인한다. */
    public void holdPermissions(String serverId) {
        jdbc.sql("SELECT 1 FROM servers WHERE server_id = :server FOR SHARE")
                .param("server", serverId)
                .query(Integer.class)
                .optional();
    }

    /** 채널 ID만 알 때 {@link #holdPermissions}와 같은 잠금을 잡는다. 채널이나 서버가 없으면 아무것도 잠그지 않는다. */
    public void holdChannelPermissions(String channelId) {
        jdbc.sql(
                        """
                        SELECT 1 FROM servers
                        WHERE server_id = (SELECT server_id FROM channels WHERE channel_id = :channel)
                        FOR SHARE
                        """)
                .param("channel", channelId)
                .query(Integer.class)
                .optional();
    }

    /**
     * 채널을 지울 때 쓴다. 환영 글을 올리는 채널이면 서버 행도 함께 바뀐다. 읽기 잠금으로 시작하면 그 채널에 글을 쓰려는 가입과 서로 기다리므로 처음부터 쓰기 잠금을
     * 잡는다.
     */
    public void lockChannelServer(String channelId) {
        jdbc.sql(
                        """
                        SELECT 1 FROM servers
                        WHERE server_id = (SELECT server_id FROM channels WHERE channel_id = :channel)
                        FOR NO KEY UPDATE
                        """)
                .param("channel", channelId)
                .query(Integer.class)
                .optional();
    }

    // 소유자 확인과 서버별 순서 변경·배정을 하나의 트랜잭션으로 묶는다.
    void lockOwner(String actor, String serverId) {
        requireAllowed(
                jdbc.sql(
                                "SELECT owner_user_id = :actor FROM servers WHERE server_id = :server FOR UPDATE")
                        .param("actor", actor)
                        .param("server", serverId));
    }

    private static void requireAllowed(JdbcClient.StatementSpec query) {
        if (!allowed(query)) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    private static boolean allowed(JdbcClient.StatementSpec query) {
        return query.query(Boolean.class).optional().orElse(false);
    }
}
