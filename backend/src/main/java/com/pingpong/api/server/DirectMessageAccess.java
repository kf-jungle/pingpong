package com.pingpong.api.server;

import java.util.Optional;

/**
 * PP-50에서 제공할 1:1 DM 권한 검사. 참여와 차단을 확인한 뒤 허용된 경우에만 상대 ID를 반환한다. 쓰기 트랜잭션에서는 검사한 관계를 커밋까지 보호한다. 그룹이나
 * 알 수 없는 채널은 거절한다.
 */
@FunctionalInterface
public interface DirectMessageAccess {
    Optional<String> peerIfAllowed(String userId, String channelId, ChannelPermission permission);
}
