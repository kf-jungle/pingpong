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
                                SELECT a.owner OR a.administrator
                                FROM channels c
                                JOIN server_member_access a ON a.server_id = c.server_id
                                WHERE c.channel_id = :channel AND a.user_id = :actor
                                """)
                        .param("channel", channelId)
                        .param("actor", userId));
    }

    /** 소유자 외에는 일반 멤버만 관리할 수 있다. 관리자 지정·회수에는 이 검사를 쓰지 않는다. */
    public void requireManageMember(String userId, String serverId, String targetId) {
        requireAllowed(
                jdbc.sql(
                                """
                                SELECT NOT t.owner AND (a.owner OR (a.administrator AND NOT t.administrator))
                                FROM server_member_access a
                                JOIN server_member_access t ON t.server_id = a.server_id
                                WHERE a.server_id = :server AND a.user_id = :actor AND t.user_id = :target
                                """)
                        .param("server", serverId)
                        .param("actor", userId)
                        .param("target", targetId));
    }

    /** 지금은 소유자와 관리자가 초대한다. 역할에 초대 권한이 생기면 여기만 고친다. */
    public boolean canInvite(String userId, String serverId) {
        return allowed(
                jdbc.sql(
                                """
                                SELECT owner OR administrator FROM server_member_access
                                WHERE server_id = :server AND user_id = :actor
                                """)
                        .param("server", serverId)
                        .param("actor", userId));
    }

    public void requireInvite(String userId, String serverId) {
        if (!canInvite(userId, serverId)) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    private static void requireAllowed(JdbcClient.StatementSpec query) {
        if (!allowed(query)) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    private static boolean allowed(JdbcClient.StatementSpec query) {
        return query.query(Boolean.class).optional().orElse(false);
    }
}
