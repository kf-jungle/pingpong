package com.pingpong.api.friend;

import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.UserResponse;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
class FriendService {
    private static final Logger log = LoggerFactory.getLogger(FriendService.class);
    private final FriendRepository friends;
    private final BlockRepository blocks;
    private final ApplicationEventPublisher events;

    FriendService(
            FriendRepository friends, BlockRepository blocks, ApplicationEventPublisher events) {
        this.friends = friends;
        this.blocks = blocks;
        this.events = events;
    }

    record Requested(FriendRequestResponse request) {}

    record Updated(UserResponse first, UserResponse second, String state) {}

    sealed interface SendResult {}

    record Pending(FriendRequestResponse request, boolean created) implements SendResult {}

    record Accepted(UserResponse friend) implements SendResult {}

    @Transactional
    SendResult send(String actor, SendFriendRequest input) {
        String target = friends.target(Names.nickname(input.nickname()), input.tag());
        if (actor.equals(target)) {
            throw new ApiException(ErrorCode.CANNOT_MESSAGE);
        }
        var pair = friends.lock(actor, target);
        // 잠금을 획득한 뒤의 스냅샷으로 세 테이블을 읽는다.
        if (blocks.between(pair)) {
            throw new ApiException(ErrorCode.CANNOT_MESSAGE);
        }
        if (friends.areFriends(pair)) {
            throw new ApiException(ErrorCode.ALREADY_FRIENDS);
        }
        var pending = friends.pending(pair);
        if (pending.isPresent()) {
            var request = pending.get();
            if (request.fromUser().userId().equals(actor)) {
                return new Pending(request, false);
            }
            return new Accepted(acceptLocked(actor, request.requestId(), pair));
        }
        var created = friends.create(actor, target);
        publishAfterCommit(new Requested(created));
        return new Pending(created, true);
    }

    FriendRequestListResponse requests(String actor) {
        var rows = friends.requests(actor);
        return new FriendRequestListResponse(
                rows.stream().filter(r -> r.toUser().userId().equals(actor)).toList(),
                rows.stream().filter(r -> r.fromUser().userId().equals(actor)).toList());
    }

    @Transactional
    UserResponse accept(String actor, String id) {
        var pair = friends.lock(actor, friends.sender(id, actor));
        return acceptLocked(actor, id, pair);
    }

    private UserResponse acceptLocked(String actor, String id, FriendRepository.Pair pair) {
        var sender = friends.consume(id, actor);
        friends.add(pair);
        var friend = friends.user(sender);
        publishAfterCommit(new Updated(friends.user(actor), friend, "added"));
        return friend;
    }

    @Transactional
    void decline(String actor, String id) {
        friends.lock(actor, friends.sender(id, actor));
        friends.consume(id, actor);
    }

    List<UserResponse> list(String actor) {
        return friends.friends(actor);
    }

    @Transactional
    void delete(String actor, String target) {
        var pair = friends.lock(actor, target);
        if (!friends.remove(pair)) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        publishRemoved(actor, target);
    }

    /** 차단할 때 부른다. 대기 중인 요청이 남으면 나중에 수락해 차단한 채로 친구가 될 수 있다. */
    @Transactional(propagation = Propagation.MANDATORY)
    void sever(String actor, String target, FriendRepository.Pair pair) {
        friends.removePending(pair);
        // 상대에게는 친구를 삭제했을 때와 같은 알림만 간다.
        if (friends.remove(pair)) {
            publishRemoved(actor, target);
        }
    }

    private void publishRemoved(String actor, String target) {
        publishAfterCommit(new Updated(friends.user(actor), friends.user(target), "removed"));
    }

    // 개인 소켓 전달에 실패하더라도 이미 확정된 관계를 다시 요청하게 하지 않는다.
    private void publishAfterCommit(Object event) {
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        try {
                            events.publishEvent(event);
                        } catch (RuntimeException failure) {
                            log.warn(
                                    "친구 알림 발행 실패. 목록 재조회로 복구 ({})",
                                    failure.getClass().getSimpleName());
                        }
                    }
                });
    }
}
