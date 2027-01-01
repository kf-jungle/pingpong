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
    private final DirectMessageAccess direct;

    ChannelAccess(JdbcClient jdbc, DirectMessageAccess direct) {
        this.jdbc = jdbc;
        this.direct = direct;
    }

    public Optional<String> directPeer(
            String userId, String channelId, ChannelPermission permission) {
        return direct.peerIfAllowed(userId, channelId, permission)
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

    /**
     * 허용하지 않으면 {@code FORBIDDEN}으로 거절한다. 채널이 없을 때도 같은 오류를 주어 있는지 알리지 않는다.
     *
     * <p>1:1 DM의 참여자가 차단 때문에 보내지 못할 때만 {@code CANNOT_MESSAGE}로 거절한다.
     */
    public void require(String userId, String channelId, ChannelPermission permission) {
        if (can(userId, channelId, permission)) {
            return;
        }
        boolean participant =
                direct.peerIfAllowed(userId, channelId, ChannelPermission.READ).isPresent();
        throw new ApiException(participant ? ErrorCode.CANNOT_MESSAGE : ErrorCode.FORBIDDEN);
    }

    public boolean can(String userId, String channelId, ChannelPermission permission) {
        return jdbc.sql(
                        """
                        SELECT c.type, m.owner
                        FROM channels c
                        LEFT JOIN server_member_access m
                            ON m.server_id = c.server_id AND m.user_id = :user
                        LEFT JOIN dm_members d
                            ON d.channel_id = c.channel_id AND d.user_id = :user
                            -- DB는 DM 명단에 서버 채널이 들어가는 것을 막지 않는다. 들어가도 서버 명단으로만 판단한다.
                            AND c.server_id IS NULL
                        WHERE c.channel_id = :channel
                            AND (m.user_id IS NOT NULL OR d.user_id IS NOT NULL
                                OR c.type = 'direct')
                        """)
                .param("channel", channelId)
                .param("user", userId)
                .query((row, index) ->
                        new Membership(row.getString("type"), row.getBoolean("owner")))
                .optional()
                // 1:1은 참여와 차단을 함께 보는 곳에 맡긴다.
                .filter(member ->
                        member.channelType().equals("direct")
                                ? direct.peerIfAllowed(userId, channelId, permission).isPresent()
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
