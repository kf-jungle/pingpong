package com.pingpong.api.friend;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.UserResponse;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 두 회원이 서로 연락할 수 있는지 답한다.
 *
 * <p>친구 요청, DM, 메시지, 파티 초대가 모두 여기에 묻는다. 기능마다 따로 확인하면 차단한 뒤에도 연락이 오는 길이 남는다.
 */
@Service
public class BlockService {
    private final BlockRepository blocks;
    private final FriendRepository users;
    private final FriendService friends;

    BlockService(BlockRepository blocks, FriendRepository users, FriendService friends) {
        this.blocks = blocks;
        this.users = users;
        this.friends = friends;
    }

    /**
     * 어느 한쪽이라도 차단했으면 거짓이다.
     *
     * <p>호출한 트랜잭션이 끝날 때까지 두 사람의 관계를 잠근다. 참을 받은 쪽이 저장을 마치기 전에 차단이 끼어들지 못한다. 여러 사람을 확인할 때는 서로 기다리지
     * 않도록 항상 같은 순서로 부른다.
     */
    @Transactional
    public boolean canContact(String userId, String otherId) {
        return !blocks.between(users.lock(userId, otherId));
    }

    List<UserResponse> list(String actor) {
        return blocks.list(actor);
    }

    @Transactional
    void block(String actor, String target) {
        if (actor.equals(target)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        users.user(target);
        var pair = users.lock(actor, target);
        blocks.add(actor, target);
        friends.sever(actor, target, pair);
    }

    /** 끊은 친구 관계는 되살리지 않는다. 다시 친구가 되려면 요청부터 보낸다. */
    @Transactional
    void unblock(String actor, String target) {
        users.lock(actor, target);
        blocks.remove(actor, target);
    }
}
