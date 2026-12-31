package com.pingpong.api.friend;

import java.util.UUID;

/** DM 접근 권한과 메시지 저장은 DM·채팅에서 관리한다. 전송 실패는 반드시 예외로 알린다. */
public interface FriendInviteDelivery {
    boolean canSend(String senderId, String receiverId);

    /** 같은 트랜잭션에서 1:1 DM을 찾거나 만들고 초대 메시지를 저장한다. 알림은 커밋 후에 보낸다. */
    void saveMessage(
            String senderId,
            String receiverId,
            UUID requestId,
            String inviteId,
            String roomId,
            String roomName);
}
