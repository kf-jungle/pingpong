package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Objects;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class RoomCallStateService {
    private final RoomRepository rooms;
    private final RoomTokenService tokens;
    private final RoomPresence presence;
    private final TransactionTemplate tx;
    private final JdbcClient db;

    RoomCallStateService(
            RoomRepository rooms,
            RoomTokenService tokens,
            RoomPresence presence,
            TransactionTemplate tx,
            JdbcClient db) {
        this.rooms = rooms;
        this.tokens = tokens;
        this.presence = presence;
        this.tx = tx;
        this.db = db;
    }

    RoomCallStateResponse update(RoomParticipant me, String token, RoomCallStateRequest request) {
        try {
            boolean connecting = "call".equals(request.target());
            var before = verify(me, token, request, false);
            // 원격 조회 중에는 DB를 잠그지 않는다. 복귀한 통화의 SID를 저장하기 전에
            // 연결 보고가 실패하면, 실제 부재를 확인한 뒤에만 이전 SID를 지울 수 있다.
            if (connecting) {
                if (!request.participantSid().equals(presence.liveSid(me))) throw changed();
            } else if (before.sid() != null
                    && !request.participantSid().equals(before.sid())
                    && presence.liveSid(me) != null) {
                throw changed();
            }
            return tx.execute(status -> {
                var state = verify(me, token, request, true);
                if (!Objects.equals(state.sid(), before.sid())) throw changed();
                var next = connecting ? request.participantSid() : null;
                // 이미 대기 중인 화면이 종료 요청만 반복해도 실제 Pong 없이 유예가 해제되지 않게 한다.
                if (Objects.equals(state.sid(), next)
                        && (!connecting || (state.deadline() == null && !state.reserved()))) {
                    return new RoomCallStateResponse(request.target(), state.version());
                }
                long version =
                        db.sql(
                                        """
                                        UPDATE participants SET livekit_sid = ?, reconnect_deadline_at = NULL,
                                               resume_until = NULL, session_version = session_version + 1
                                        WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                                        RETURNING session_version
                                        """)
                                .params(next, me.roomId(), me.participantId())
                                .query(Long.class)
                                .single();
                return new RoomCallStateResponse(request.target(), version);
            });
        } catch (DataAccessException | TransactionException ex) {
            throw new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE);
        }
    }

    private RoomRepository.Recovery verify(
            RoomParticipant me, String token, RoomCallStateRequest request, boolean lock) {
        var state =
                rooms.recovery(me, lock)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        if (tokens.find(token).filter(me::equals).isEmpty())
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        if (state.version() != request.expectedSessionVersion()
                || (state.expired() && !state.reserved())) {
            throw changed();
        }
        if ("call".equals(request.target()) && !state.consented())
            throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        return state;
    }

    private static ApiException changed() {
        return new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
    }
}
