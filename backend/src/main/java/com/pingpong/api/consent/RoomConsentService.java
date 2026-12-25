package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RoomConsentService {
    private final RoomParticipation participation;
    private final ConsentHistory history;

    RoomConsentService(RoomParticipation participation, ConsentHistory history) {
        this.participation = participation;
        this.history = history;
    }

    @Transactional
    public Consents update(RoomParticipant participant, Consents request) {
        request.requireAiProcessing();
        boolean guest =
                participation
                        .updateConsents(participant, request)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        history.recordRoomChange(participant, request, guest);
        return request;
    }
}
