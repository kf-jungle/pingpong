package com.pingpong.api.dm;

import com.pingpong.api.chat.RoomInviteMessages;
import com.pingpong.api.friend.BlockService;
import com.pingpong.api.friend.FriendInviteDelivery;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 파티 초대를 두 사람의 1:1 DM에 남긴다. 처음 대화하는 사이면 대화방도 만든다. */
@Service
class DmInviteDelivery implements FriendInviteDelivery {
    private final DmService dms;
    private final BlockService blocks;
    private final RoomInviteMessages invites;

    DmInviteDelivery(DmService dms, BlockService blocks, RoomInviteMessages invites) {
        this.dms = dms;
        this.blocks = blocks;
        this.invites = invites;
    }

    @Override
    public boolean canSend(String senderId, String receiverId) {
        return blocks.canContact(senderId, receiverId);
    }

    // 저장에 실패하면 발급한 초대와 새로 만든 대화방도 함께 취소한다.
    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void saveMessage(
            String senderId,
            String receiverId,
            UUID requestId,
            String inviteId,
            String roomId,
            String roomName) {
        var dm = dms.open(senderId, List.of(receiverId), null).dm();
        invites.send(
                new RoomInviteMessages.Command(
                        dm.channelId(), senderId, requestId, inviteId, roomId, roomName));
    }
}
