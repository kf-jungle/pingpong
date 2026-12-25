package com.pingpong.api.call;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "LiveKit 웹훅")
@RestController
@RequestMapping("/api/v1")
class LiveKitWebhookController {

    @Operation(
            summary = "LiveKit 입장·퇴장 이벤트 수신",
            description =
                    """
                    **우선순위:** P0 · **인증:** Service

                    - 요청 형식은 LiveKit이 정하므로 `snake_case`를 쓰지 않는다. 본문에서 사용할 필드는 다음과 같다.
                      - `id`: 이벤트 ID. 중복 처리 방지에 사용 (제안)
                      - `event`: 이벤트 이름. `participant_joined`, `participant_left`를 처리 (제안)
                      - `createdAt`: 이벤트 발생 시각. UNIX 시각(초) (제안)
                      - `room.name`: LiveKit 방 이름. PingPong의 `room_id`와 연결. `room`은 방과 관련된 이벤트에만 포함 (제안)
                      - `participant.identity`: LiveKit 참여자 식별자. PingPong의 `participant_id`와 연결. `participant`는 참여자 이벤트에만 포함 (제안)
                    - `Content-Type`은 `application/webhook+json`이다. `Authorization` 헤더의 JWT에 본문의 SHA-256 해시가 들어 있으므로, 본문을 변환하기 전의 원문으로 검증한다.
                    - LiveKit은 전송에 실패하면 여러 번 재시도하지만 도착을 보장하지 않는다. 같은 `id`는 한 번만 처리하고, 처리하지 않는 이벤트에도 204를 반환한다. 오류를 반환하면 재시도가 끝날 때까지 다음 이벤트가 늦어진다. [LiveKit 웹훅 문서](https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events/)\
                    """)
    @SecurityRequirement(name = "livekitSignature")
    @ApiResponse(responseCode = "204", description = "이벤트 처리 완료. 응답 본문 없음")
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: `Authorization` 헤더의 서명 또는 본문 해시가 일치하지 않음")
    @PostMapping(path = "/webhooks/livekit", consumes = "application/webhook+json")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void receive(@RequestBody String body) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
