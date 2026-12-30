package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomRepository.Recovery;
import java.util.Objects;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class RoomRecoveryService {
    private static final Logger log = LoggerFactory.getLogger(RoomRecoveryService.class);

    private final RoomRepository rooms;
    private final RoomTokenService tokens;
    private final RoomPresence presence;
    private final TransactionTemplate tx;

    RoomRecoveryService(
            RoomRepository rooms,
            RoomTokenService tokens,
            RoomPresence presence,
            TransactionTemplate tx) {
        this.rooms = rooms;
        this.tokens = tokens;
        this.presence = presence;
        this.tx = tx;
    }

    private Optional<RoomParticipant> mine(CurrentUser user) {
        var active = rooms.activeParticipations(user);
        if (active.size() > 1) throw changed();
        return active.stream().findFirst();
    }

    private Recovery owned(CurrentUser user, RoomParticipant me, boolean lock) {
        var state =
                rooms.recovery(me, lock).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (state.owner() == null) throw new ApiException(ErrorCode.FORBIDDEN);
        if (!state.owner().equals(user.ownerSessionRef())) {
            // 게스트 ID 는 세션마다 다르므로 다른 기기에서 참여 중일 수 있는 사람은 회원뿐이다.
            throw new ApiException(
                    user.type() == CurrentUser.Type.MEMBER
                            ? ErrorCode.IN_ROOM_ON_OTHER_DEVICE
                            : ErrorCode.FORBIDDEN);
        }
        return state;
    }

    CurrentRoomResponse current(CurrentUser user) {
        try {
            var me = mine(user).orElse(null);
            if (me == null) return new CurrentRoomResponse("none", null);
            var state = owned(user, me, false);
            var details =
                    new CurrentRoomDetails(
                            me.roomId(), me.participantId(), state.version(), state.deadline());
            if (state.expired() || state.reserved())
                return new CurrentRoomResponse("pending", details);
            var live = presence.liveSid(me);
            if (live != null && state.sid() != null && !live.equals(state.sid())) {
                return new CurrentRoomResponse("pending", details);
            }
            if (live != null || presence.online(me))
                return new CurrentRoomResponse("confirm_transfer", details);
            return new CurrentRoomResponse(state.sid() == null ? "ready" : "reconnecting", details);
        } catch (DataAccessException | TransactionException failure) {
            throw new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE);
        }
    }

    ResumeRoomResponse resume(CurrentUser user, ResumeRoomRequest request) {
        try {
            var me = mine(user).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
            var before = owned(user, me, false);
            if (!me.participantId().equals(request.expectedParticipantId())
                    || before.version() != request.expectedSessionVersion()
                    || before.reserved()
                    || before.expired()) throw changed();
            // LiveKit 네트워크 조회 중에 방의 입장이나 퇴장을 막지 않는다.
            var oldHash = tokens.currentHash(me);
            var live = presence.liveSid(me);
            if (live != null && before.sid() != null && !live.equals(before.sid())) throw changed();
            var until =
                    tx.execute(status -> {
                        var state = lock(user, me, request);
                        if (state.version() != before.version()
                                || state.reserved()
                                || state.expired()
                                || !Objects.equals(before.sid(), state.sid())
                                || !Objects.equals(oldHash, tokens.currentHash(me))
                                || (live != null || presence.online(me))
                                        != request.confirmTransfer()) {
                            throw changed();
                        }
                        return rooms.reserve(me, state.version());
                    });
            long version = before.version() + 1;
            // 예약을 먼저 커밋한다. 장애 시 이전 해시를 되쓰지 않고 짧은 예약이 끝난 후 재조회한다.
            var issued =
                    tx.execute(status -> {
                        var state = lock(user, me, request);
                        if (state.version() != version
                                || !state.reserved()
                                || !Objects.equals(before.sid(), state.sid())
                                || (!request.confirmTransfer() && presence.online(me)))
                            throw changed();
                        return tokens.replace(me, oldHash, until);
                    });
            try {
                presence.replaced(me);
            } catch (RuntimeException ex) {
                log.warn("복귀 후 이전 소켓 정리 실패: {}", ex.getClass().getSimpleName());
            }
            var target = live != null || before.sid() != null ? "call" : "room";
            return new ResumeRoomResponse(
                    me.roomId(),
                    me.participantId(),
                    issued.roomToken(),
                    issued.livekitToken(),
                    target,
                    version);
        } catch (DataAccessException | TransactionException failure) {
            throw new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE);
        }
    }

    private Recovery lock(CurrentUser user, RoomParticipant me, ResumeRoomRequest request) {
        rooms.room(me.roomId(), true).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        rooms.lockEntry(user);
        if (mine(user).filter(me::equals).isEmpty()) throw new ApiException(ErrorCode.FORBIDDEN);
        var state = owned(user, me, true);
        if (!state.consented()) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        if (request.code() != null && !me.roomId().equals(rooms.resolveInvite(request.code())))
            throw changed();
        return state;
    }

    @Transactional
    public String issueLiveKitToken(RoomParticipant me, String token) {
        var state =
                rooms.recovery(me, true)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        if (tokens.find(token).filter(me::equals).isEmpty()
                || (state.expired() && !state.reserved())) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        if (!state.consented()) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        return tokens.issueLiveKitToken(me);
    }

    private static ApiException changed() {
        return new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
    }
}
