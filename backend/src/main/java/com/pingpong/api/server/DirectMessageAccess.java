package com.pingpong.api.server;

import java.util.Optional;

/**
 * 1:1 DM의 권한 검사. 참여와 차단을 확인해 허용할 때만 상대의 회원 ID를 준다. 그룹이나 알 수 없는 채널은 거절한다.
 *
 * <p>쓰기를 허용하면 호출한 트랜잭션이 끝날 때까지 차단이 끼어들지 못하게 한다.
 */
@FunctionalInterface
public interface DirectMessageAccess {
    Optional<String> peerIfAllowed(String userId, String channelId, ChannelPermission permission);
}
