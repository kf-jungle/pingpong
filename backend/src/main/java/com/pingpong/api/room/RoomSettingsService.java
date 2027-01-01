package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.InterpretationSettingsResponse;
import com.pingpong.api.call.UpdateInterpretationSettingsRequest;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomEventPublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** 내 언어와 통역 설정을 저장하고 워커, 화면 순서로 알린다. */
@Service
public class RoomSettingsService {
    private static final Logger log = LoggerFactory.getLogger(RoomSettingsService.class);

    private final RoomRepository rooms;
    private final RoomTokenService tokens;
    private final RoomStateService state;
    private final RoomEventPublisher events;
    private final TransactionTemplate tx;

    RoomSettingsService(
            RoomRepository rooms,
            RoomTokenService tokens,
            RoomStateService state,
            RoomEventPublisher events,
            TransactionTemplate tx) {
        this.rooms = rooms;
        this.tokens = tokens;
        this.state = state;
        this.events = events;
        this.tx = tx;
    }

    public InterpretationSettingsResponse update(
            RoomParticipant me, UpdateInterpretationSettingsRequest request, String token) {
        var saved = tx.execute(status -> save(me, request, token));
        // 트랜잭션이 끝나면 워커용 Redis 상태는 이미 공개됐다. 화면에는 그 뒤에 알린다.
        if (saved.speakLangChanged()) announce(me);
        return saved.settings();
    }

    private RoomRepository.SavedSettings save(
            RoomParticipant me, UpdateInterpretationSettingsRequest request, String token) {
        var saved =
                rooms.updateSettings(me, request)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        // 행을 잠근 뒤 확인해야 복귀로 토큰이 바뀐 이전 탭의 변경을 되돌릴 수 있다.
        if (tokens.find(token).filter(me::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        // 값이 같아도 부른다. 앞서 Redis에 반영하지 못했다면 다시 저장할 때 맞춰진다.
        state.onSettingsChanged(me.roomId());
        return saved;
    }

    private void announce(RoomParticipant me) {
        try {
            // 저장한 뒤 퇴장했을 수 있으므로 지금 명단에서 다시 찾는다.
            var members = rooms.activeMembers(me.roomId());
            members.stream()
                    .map(RoomRepository.Member::profile)
                    .filter(profile -> profile.participantId().equals(me.participantId()))
                    .findFirst()
                    .ifPresent(profile ->
                            events.publishParticipantUpdated(me.roomId(), profile, members.size()));
        } catch (RuntimeException e) {
            log.warn("발화 언어 변경 알림 전송 실패: {}", e.getClass().getSimpleName());
        }
    }
}
