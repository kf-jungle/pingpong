package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelGrants.Action;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * 이 회원이 이 채널에서 읽거나 써도 되는지 답한다.
 *
 * <p>메시지, 입장, 실시간 알림이 모두 여기에 묻는다. 확인하는 곳이 나뉘면 규칙을 바꿀 때 한쪽만 고치게 되어, 목록에는 없는 채널의 알림이 갈 수 있다.
 */
@Service
public class ChannelAccess {

    private final ChannelGrants grants;
    private final DirectMessageAccess direct;

    ChannelAccess(ChannelGrants grants, DirectMessageAccess direct) {
        this.grants = grants;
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

    /** PP-105에서 키는 읽을 수 있는 채널 ID, 값은 쓰기 가능 여부다. 음성 접속·발언은 별도다. */
    public Map<String, Boolean> readableChannels(String userId, String serverId) {
        return grants.readableInServer(userId, serverId);
    }

    /** 알림 목록은 모든 가입 서버의 읽을 수 있는 문자·공지 채널을 한 번에 조회한다. */
    public Map<String, Boolean> readableTextChannels(String userId) {
        return grants.readableTextChannels(userId);
    }

    /** 회원 한 명이 채널 하나에 있는 자리. */
    public record Seat(String userId, String channelId) {}

    /** 여러 사람이 각자의 서버 채널을 아직 읽을 수 있는지 한 번에 확인한다. 읽을 수 있는 자리만 돌려준다. */
    public Set<Seat> readableSeats(List<Seat> seats) {
        return grants.readableSeats(seats);
    }

    public record ServerReader(String serverId, boolean owner, boolean timedOut) {}

    /** 읽기 전용 공지에서도 반응할 수 있으므로 쓰기 권한과 타임아웃을 구분한다. */
    public ServerReader requireServerReader(String userId, String channelId) {
        var member =
                grants.membership(channelId, userId)
                        .filter(m -> m.serverId() != null && m.allows(Action.READ))
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        return new ServerReader(member.serverId(), member.owner(), member.timedOut());
    }

    public boolean can(String userId, String channelId, ChannelPermission permission) {
        return grants.membership(channelId, userId)
                // 1:1은 참여와 차단을 함께 보는 곳에 맡긴다.
                .filter(member ->
                        member.channelType().equals("direct")
                                ? direct.peerIfAllowed(userId, channelId, permission).isPresent()
                                : member.allows(
                                        switch (permission) {
                                            case READ -> Action.READ;
                                            case WRITE -> Action.WRITE;
                                        }))
                .isPresent();
    }
}
