package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RoomConsentService {
    private final RoomParticipation participation;
    private final ConsentHistory history;
    private final RoomTokenService tokens;

    RoomConsentService(
            RoomParticipation participation, ConsentHistory history, RoomTokenService tokens) {
        this.participation = participation;
        this.history = history;
        this.tokens = tokens;
    }

    @Transactional
    public Consents update(RoomParticipant participant, Consents request, String token) {
        request.requireAiProcessing();
        boolean guest =
                participation
                        .updateConsents(participant, request)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        // UPDATE가 복귀와 같은 참여자 행을 잠근 뒤 확인한다. 이전 탭의 요청이면 동의 변경도 롤백한다.
        if (tokens.find(token).filter(participant::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        history.recordRoomChange(participant, request, guest);
        return request;
    }
}
