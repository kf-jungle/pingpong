package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
class RoomCallController {

    private final RoomTokenService roomTokens;

    RoomCallController(RoomTokenService roomTokens) {
        this.roomTokens = roomTokens;
    }

    @PostMapping("/rooms/{room_id}/livekit-token")
    IssueLiveKitTokenResponse issueLiveKitToken(@AuthenticationPrincipal RoomParticipant me) {
        return new IssueLiveKitTokenResponse(roomTokens.issueLiveKitToken(me));
    }
}
