package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Optional;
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

    private final Optional<DirectMessageAccess> direct;

    ChannelAccess(JdbcClient jdbc, Optional<DirectMessageAccess> direct) {
        this.jdbc = jdbc;
        this.direct = direct;
    }

    /** 호출부에서 direct 채널임을 확인한다. PP-50이 연결되기 전에는 누구에게도 허용하지 않는다. */
    public Optional<String> directPeer(
            String userId, String channelId, ChannelPermission permission) {
        return direct.flatMap(d -> d.peerIfAllowed(userId, channelId, permission))
                .filter(peer -> !peer.isBlank() && !peer.equals(userId));
    }

    /** 1:1 메시지와 초대 모두 발신과 수신 권한이 같은 두 사람을 가리켜야 한다. */
    public Optional<String> deliveryPeer(String sender, String channel) {
        return directPeer(sender, channel, ChannelPermission.WRITE)
                .filter(peer ->
                        directPeer(peer, channel, ChannelPermission.READ)
                                .filter(sender::equals)
                                .isPresent());
    }

    /** 허용하지 않으면 {@code FORBIDDEN}으로 거절한다. 채널이 없을 때도 같은 오류를 주어 있는지 알리지 않는다. */
    public void require(String userId, String channelId, ChannelPermission permission) {
        if (!can(userId, channelId, permission)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    public boolean can(String userId, String channelId, ChannelPermission permission) {
        return jdbc.sql(
                        """
                        SELECT c.type, m.owner
                        FROM channels c
                        LEFT JOIN server_member_access m ON m.server_id = c.server_id AND m.user_id = :user
                        WHERE c.channel_id = :channel AND (m.user_id IS NOT NULL OR c.type = 'direct')
                        """)
                .param("channel", channelId)
                .param("user", userId)
                .query((row, index) ->
                        new Membership(row.getString("type"), row.getBoolean("owner")))
                .optional()
                .filter(member ->
                        member.channelType().equals("direct")
                                ? directPeer(userId, channelId, permission).isPresent()
                                : allows(member, permission))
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
