package com.pingpong.api.friend;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.profile.UserResponse;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** 명령으로 지금 방에 친구를 부를 때 쓴다. 보낼 수 있는지는 초대 버튼과 같은 곳에서 확인한다. */
@Service
public class RoomFriendInvites {

    private final FriendService friends;
    private final FriendInviteService invites;

    RoomFriendInvites(FriendService friends, FriendInviteService invites) {
        this.friends = friends;
        this.invites = invites;
    }

    public List<UserResponse> friends(String userId) {
        return friends.list(userId);
    }

    /** 같은 {@code requestId} 로 다시 불러도 한 번만 보낸다. */
    public void send(RoomParticipant me, String friendId, UUID requestId) {
        invites.send(me, new InviteFriendRequest(friendId, requestId.toString()));
    }
}
