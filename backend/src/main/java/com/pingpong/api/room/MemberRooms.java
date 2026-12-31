package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** 로그인·로그아웃·계정 동의가 바뀔 때 참여 중인 방을 확인하고 정리한다. */
@Service
public class MemberRooms {
    private static final int LEAVE_ATTEMPTS = 5;
    private final PartyRoomService party;
    private final RoomRepository rooms;
    private final TransactionTemplate tx;

    MemberRooms(PartyRoomService party, RoomRepository rooms, TransactionTemplate tx) {
        this.party = party;
        this.rooms = rooms;
        this.tx = tx;
    }

    /** 이 브라우저의 세션으로 들어간 방이 있는지. 로그인하면 세션이 바뀌어 그 방으로 복귀할 수 없게 된다. */
    public boolean activeHere(UUID sessionRef) {
        return !rooms.activeInSession(sessionRef).isEmpty();
    }

    /** 진행 중인 입장이 끝나기를 기다렸다가 방에 없을 때만 세션을 바꾼다. change 는 이전 세션을 저장소에서 바로 지워야 한다. */
    public <T> T changeSession(UUID sessionRef, Supplier<T> change) {
        return tx.execute(status -> {
            rooms.lockSession(sessionRef);
            if (activeHere(sessionRef)) throw new ApiException(ErrorCode.LEAVE_ROOM_FIRST);
            return change.get();
        });
    }

    /** 이 세션으로 들어간 방에서 나가고 세션을 끝낸다. 퇴장이 실패하면 세션을 남겨 다시 로그아웃할 수 있다. */
    public void endSession(UUID sessionRef, Runnable end) {
        leaveThen(
                () -> rooms.activeInSession(sessionRef),
                () -> rooms.lockSession(sessionRef),
                () -> {
                    end.run();
                    return true;
                });
    }

    /** 모든 기기의 방에서 나가고 change 를 저장한다. 하나라도 실패하면 둘 다 되돌린다. */
    public <T> T leaveEverywhere(CurrentUser user, Supplier<T> change) {
        return leaveThen(
                () -> rooms.activeParticipations(user), () -> rooms.lockEntry(user), change);
    }

    /** 이 기기로 들어간 방만 남기고 다른 기기의 방에서 나간다. */
    public <T> T leaveOtherDevices(CurrentUser user, Supplier<T> change) {
        return leaveThen(
                () -> {
                    var here = rooms.activeInSession(user.ownerSessionRef());
                    return rooms.activeParticipations(user).stream()
                            .filter(room -> !here.contains(room))
                            .toList();
                },
                () -> rooms.lockEntry(user),
                change);
    }

    private <T> T leaveThen(
            Supplier<List<RoomParticipant>> active, Runnable lockEntry, Supplier<T> change) {
        for (int i = 0; i < LEAVE_ATTEMPTS; i++) {
            var done =
                    tx.execute(status -> {
                        // 입장과 같은 순서(방 → 입장 → 회원)로 잠가야 서로를 기다리다 멈추지 않는다.
                        var found = active.get();
                        found.stream()
                                .map(RoomParticipant::roomId)
                                .distinct()
                                .sorted()
                                .forEach(id -> rooms.room(id, true));
                        lockEntry.run();
                        // 잠그기 전 목록에는 조회하는 사이에 들어온 이 기기의 참여가 섞일 수 있다. 잠근 뒤의 목록으로만 나간다.
                        var leaving = active.get();
                        // 기다리는 동안 새로 들어간 방은 잠그지 않았으므로 처음부터 다시 한다.
                        if (!found.containsAll(leaving)) return Optional.<T>empty();
                        leaving.forEach(party::leaveWithoutToken);
                        return Optional.of(change.get());
                    });
            if (done.isPresent()) return done.get();
        }
        throw new ApiException(ErrorCode.INTERNAL_ERROR);
    }
}
