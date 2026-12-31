package com.pingpong.api.friend;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class FriendInviteService {
    enum Status {
        ACTIVE,
        FULL,
        EXPIRED,
        REVOKED
    }

    private final FriendRepository friends;
    private final FriendInviteRepository invites;
    private final Optional<FriendInviteDelivery> delivery;

    FriendInviteService(
            FriendRepository friends,
            FriendInviteRepository invites,
            Optional<FriendInviteDelivery> delivery) {
        this.friends = friends;
        this.invites = invites;
        this.delivery = delivery;
    }

    @Transactional
    void send(RoomParticipant caller, InviteFriendRequest request) {
        var sender = invites.sender(caller);
        var receiverId = request.userId();
        if (!invites.userExists(receiverId)) throw new ApiException(ErrorCode.USER_NOT_FOUND);
        if (sender.userId().equals(receiverId)) throw new ApiException(ErrorCode.CANNOT_MESSAGE);
        var pair = friends.lock(sender.userId(), receiverId);
        if (!friends.areFriends(pair)) throw new ApiException(ErrorCode.CANNOT_MESSAGE);
        var dm = requireDelivery();
        if (!dm.canSend(sender.userId(), receiverId))
            throw new ApiException(ErrorCode.CANNOT_MESSAGE);

        var requestId =
                request.requestId() == null
                        ? UUID.randomUUID()
                        : UUID.fromString(request.requestId());
        var inviteId = "inv_" + UUID.randomUUID();
        if (invites.create(
                inviteId,
                caller,
                sender.userId(),
                receiverId,
                requestId,
                pair.low(),
                pair.high())) {
            dm.saveMessage(
                    sender.userId(),
                    receiverId,
                    requestId,
                    inviteId,
                    caller.roomId(),
                    sender.roomName());
        }
    }

    @Transactional(readOnly = true)
    Status status(String inviteId, String receiverId) {
        var invite = invites.find(inviteId, receiverId);
        if (invite.revoked() || !requireDelivery().canSend(invite.senderId(), receiverId))
            return Status.REVOKED;
        if (invite.expired()) return Status.EXPIRED;
        return invite.full() ? Status.FULL : Status.ACTIVE;
    }

    private FriendInviteDelivery requireDelivery() {
        return delivery.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED));
    }
}
