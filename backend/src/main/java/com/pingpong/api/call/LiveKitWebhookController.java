package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomPresenceScanner;
import io.livekit.server.WebhookReceiver;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import livekit.LivekitModels.ParticipantInfo;
import livekit.LivekitWebhook.WebhookEvent;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "LiveKit 웹훅")
@RestController
@RequestMapping("/api/v1")
class LiveKitWebhookController {

    private final WebhookReceiver webhooks;
    private final RoomPresenceScanner presence;

    LiveKitWebhookController(
            @Value("${livekit.api-key}") String apiKey,
            @Value("${livekit.api-secret}") String apiSecret,
            RoomPresenceScanner presence) {
        this.webhooks = new WebhookReceiver(apiKey, apiSecret);
        this.presence = presence;
    }

    @Operation(
            summary = "LiveKit 입장·퇴장 이벤트 수신",
            description =
                    """
                    **우선순위:** P0 · **인증:** Service

                    - 요청 형식은 LiveKit이 정하므로 `snake_case`를 쓰지 않는다. 본문에서 사용할 필드는 다음과 같다.
                      - `event`: 이벤트 이름. `participant_left`만 처리 (제안)
                      - `room.name`: LiveKit 방 이름. PingPong의 `room_id`와 연결. `room`은 방과 관련된 이벤트에만 포함 (제안)
                      - `participant.identity`: LiveKit 참여자 식별자. PingPong의 `participant_id`와 연결. `participant`는 참여자 이벤트에만 포함 (제안)
                      - `participant.kind`: 참여자 종류. 사람이면 생략되고, 통역 워커(`AGENT`)는 처리하지 않음 (제안)
                    - 통화 퇴장을 바로 방 퇴장으로 처리하지 않는다. 통화와 방 WebSocket이 모두 끊기고 60초 안에 돌아오지 않을 때만 퇴장시킨다.
                    - `Content-Type`은 `application/webhook+json`이다. `Authorization` 헤더의 JWT에 본문의 SHA-256 해시가 들어 있으므로, 본문을 변환하기 전의 원문으로 검증한다.
                    - LiveKit은 전송에 실패하면 여러 번 재시도하지만 도착을 보장하지 않는다. 같은 이벤트가 여러 번 와도 결과가 같고, 처리하지 않는 이벤트에도 204를 반환한다. 오류를 반환하면 재시도가 끝날 때까지 다음 이벤트가 늦어진다. [LiveKit 웹훅 문서](https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events/)\
                    """)
    @SecurityRequirement(name = "livekitSignature")
    @ApiResponse(responseCode = "204", description = "이벤트 처리 완료. 응답 본문 없음")
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: `Authorization` 헤더의 서명 또는 본문 해시가 일치하지 않음")
    @PostMapping(path = "/webhooks/livekit", consumes = "application/webhook+json")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void receive(
            @RequestBody String body,
            @Parameter(hidden = true)
                    @RequestHeader(name = HttpHeaders.AUTHORIZATION, required = false)
                    String signature) {
        var event = verify(body, signature);
        var participant = event.getParticipant();
        // 통역 워커도 참여자로 방에 들어오므로 사람의 퇴장만 넘긴다. 입장은 방 입장 API 가 이미 저장했다.
        if (event.getEvent().equals("participant_left")
                && participant.getKind() == ParticipantInfo.Kind.STANDARD) {
            presence.onDisconnected(
                    new RoomParticipant(event.getRoom().getName(), participant.getIdentity()));
        }
    }

    private WebhookEvent verify(String body, String signature) {
        try {
            return webhooks.receive(body, signature);
        } catch (RuntimeException e) {
            // 서명이 없거나, 키나 본문이 다르면 라이브러리가 저마다 다른 예외를 던진다.
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }
}
