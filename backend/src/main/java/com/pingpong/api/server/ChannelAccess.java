package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * 이 회원이 이 채널에서 읽거나 써도 되는지 답한다.
 *
 * <p>메시지, 입장, 실시간 알림이 모두 여기에 묻는다. 확인하는 곳이 나뉘면 규칙을 바꿀 때 한쪽만 고치게 되어, 목록에는 없는 채널의 알림이 갈 수 있다.
 */
@Service
public class ChannelAccess {

    private record Membership(String channelType, boolean owner) {}

    private final JdbcClient jdbc;

    ChannelAccess(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 허용하지 않으면 {@code FORBIDDEN}으로 거절한다. 채널이 없을 때도 같은 오류를 주어 있는지 알리지 않는다. */
    public void require(String userId, String channelId, ChannelPermission permission) {
        if (!can(userId, channelId, permission)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    /** DM은 참여자를 저장하는 테이블이 아직 없어 모두 거절한다. */
    public boolean can(String userId, String channelId, ChannelPermission permission) {
        return jdbc.sql(
                        """
                        SELECT c.type, s.owner_user_id = m.user_id AS owner
                        FROM channels c
                        JOIN servers s ON s.server_id = c.server_id
                        JOIN server_members m ON m.server_id = c.server_id
                        WHERE c.channel_id = :channel AND m.user_id = :user
                        """)
                .param("channel", channelId)
                .param("user", userId)
                .query((row, index) ->
                        new Membership(row.getString("type"), row.getBoolean("owner")))
                .optional()
                .filter(member -> allows(member, permission))
                .isPresent();
    }

    private static boolean allows(Membership member, ChannelPermission permission) {
        // 서버 주인은 모든 권한을 항상 가진다. 채널별 권한이 생겨도 주인을 가장 먼저 통과시킨다.
        if (member.owner()) {
            return true;
        }
        return switch (permission) {
            case READ -> true;
            case WRITE -> !member.channelType().equals("announcement");
        };
    }
}
