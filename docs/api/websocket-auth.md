# WebSocket 인증 전달 방식과 거부 응답

> 상태: 제안 (2026-12-25, 소희 · PP-17). 노션 사본이 아니다. [WebSocket 이벤트 명세서](websocket.md) 5장과 [TTS·입장 함수 입출력 형식](tts-room-functions.md) 6.6절에서 미정으로 남겨 둔 WebSocket 인증 전달 방식과 거부 응답을 정리한다.

## 1. 회원 세션과 방 참여자 토큰 구분

| 연결 경로 | 대상 | 인증 수단 | 검증 시점과 담당 | 미인증 거부 |
|---|---|---|---|---|
| `/ws/me` | 로그인 회원 | HttpOnly 세션 쿠키 (Redis 세션) | 핸드셰이크 전 `SecurityConfig` (`hasRole("USER")`, 지호 PP-12) | HTTP `401` `LOGIN_REQUIRED` |
| `/ws/rooms/{room_id}` | 방 참여자 (회원·게스트) | 연결 직후 **첫 텍스트 메시지**의 `room_token` | 핸드셰이크 허용(`permitAll`) 뒤 `RoomWebSocketHandler`가 `RoomTokenService.find`와 `RoomParticipation.isActive` 확인 | `auth.error` 전송 후 WebSocket Close |

- 브라우저 WebSocket은 핸드셰이크에 `Authorization` 헤더를 붙일 수 없고, URL 쿼리 문자열에 `room_token`을 넣으면 서버·프록시 로그에 노출된다. 따라서 연결 직후 첫 JSON 메시지로 전달한다.
- 서버와 브라우저는 `room_token` 원문을 로그에 남기지 않는다.
- 배포 웹(`https://ping-pong.tech`)은 방 조회에 `https://api.ping-pong.tech`, 방 연결에 `wss://api.ping-pong.tech`를 쓴다. 로컬에서는 개발 서버가 `/api`와 `/ws`를 프록시한다.

## 2. `/ws/rooms/{room_id}` 인증 흐름

1. 브라우저가 `/ws/rooms/{room_id}`에 WebSocket으로 연결한다. 서버는 이 시점에 세션을 미인증 상태로 두고 인증 제한 시간 타이머(기본 5초)를 시작한다.
2. 인증이 끝나기 전에는 어떤 방 이벤트도 전송하지 않는다([`tts-room-functions.md`](tts-room-functions.md) R14).
3. 브라우저는 연결 직후 첫 메시지로 `auth`를 보낸다.

```json
{
  "type": "auth",
  "data": {
    "room_token": "<room_token>"
  }
}
```

4. 서버는 다음 세 가지를 순서대로 확인한다.
   1. `RoomTokenService.find(room_token)`이 참여자를 반환하는지 확인한다. 비어 있으면 만료·위조·회수된 토큰이다.
   2. 반환된 `RoomParticipant.roomId()`가 경로의 `{room_id}`와 같은지 확인한다(R14).
   3. `RoomParticipation.isActive(roomId, participantId)`가 `true`인지 확인한다(R6). DB에서 이미 퇴장했거나 내보내진 미참여자면 거부한다.
5. 모두 통과하면 서버는 세션 잠금을 잡고 타이머를 취소한 뒤 세션을 방·참여자 목록에 등록한다. 등록 후 같은 잠금 안에서 참여 여부를 다시 확인하고 `auth.ok`를 보낸다. 처음 확인한 뒤 퇴장이 확정됐거나 재확인에 실패하면 등록을 취소하며, 인증 응답 전송에 실패해도 등록을 취소한다. 방 이벤트도 같은 잠금을 사용하므로 인증 응답 전송 중 발생한 이벤트는 응답 뒤에 전달되고, 등록이 해제된 세션에는 전달하지 않는다.

```json
{
  "type": "auth.ok",
  "data": {
    "room_id": "r_7",
    "participant_id": "p_1"
  }
}
```

## 3. 거부 응답과 Close 코드

인증에 실패하면 서버는 `auth.error` 메시지를 한 번 보낸 뒤 지정된 Close 코드로 연결을 닫는다. 에러 코드는 기존 [`ErrorCode`](../../backend/src/main/java/com/pingpong/api/common/error/ErrorCode.java) 값을 그대로 쓴다.

```json
{
  "type": "auth.error",
  "data": {
    "code": "ROOM_TOKEN_INVALID",
    "message": "방 입장 정보가 유효하지 않습니다. 다시 입장해 주세요."
  }
}
```

| 상황 | `data.code` | Close 코드 | 클라이언트 처리 |
|---|---|---|---|
| 토큰 없음·위조·만료·회수됨 | `ROOM_TOKEN_INVALID` | `4401` | 자동 재연결 중단, 초대 코드 재입장 안내 |
| DB상 퇴장·미참여자 (`isActive == false`) | `ROOM_TOKEN_INVALID` | `4401` | 자동 재연결 중단, 재입장 안내 |
| 다른 방의 `room_token` | `FORBIDDEN` | `4403` | 자동 재연결 중단, 접근 거부 안내 |
| 인증 제한 시간 초과 (5초) | `ROOM_TOKEN_INVALID` | `4408` | 재연결 시도 가능 |
| JSON 형식 오류·인증 전 일반 메시지 전송 | `INVALID_REQUEST` | `4400` | 연결 종료 |

## 4. 이벤트 전달 범위와 재연결 복원

- **연결 유지** — 서버는 방 이벤트가 없어도 [Nginx의 120초 읽기 제한](../../infra/edge/conf/https.conf)에 걸리지 않도록 인증된 세션에 기본 20초 간격으로 WebSocket Ping 제어 프레임을 보낸다. 브라우저가 자동으로 Pong을 보낸다. 전송에 실패하거나 다음 Ping을 보낼 때까지 Pong이 오지 않으면 해당 연결만 닫는다. 인터넷이 끊기면 종료 신호가 오지 않으므로 이렇게 알아낸다.
- **방 전체**: `participant.joined`, `participant.left`, `participant.updated`, `room.updated`, `glossary.updated`
  - DB에서 퇴장 확정이 커밋되면 `participant.left`를 보낸 뒤 대상 참여자의 모든 탭에서 구독을 종료한다. 직접 나가면 `4401`, 내보내면 `4403`을 쓴다. 일시적인 연결 끊김에는 퇴장 이벤트를 발행하지 않는다.
- **영향받는 참여자**: `interpretation.status` (`state`: `ok` | `failed` | `recovered`, `stage`: `stt` | `translation` | `tts` | `worker` | `null`)
  - 브라우저는 `failed`를 받으면 기존 청취 설정과 음량을 별도 보관한 채 원음으로 전환하고 장애 알림을 표시한다. `recovered` 또는 `ok`를 받으면 보관한 설정을 복원한다.
- **본인 전용**: `voice_clone.status` (`voice_sample_id`, `state`, `attempt`, `reason`)
  - 해당 `participant_id`의 세션에만 전송하며 같은 방의 다른 참여자에게 전달하지 않는다.
- **재연결 복원**:
  - 서버는 연결이 끊긴 동안의 이벤트를 재전송하지 않는다.
  - 브라우저는 비정상 종료 시 지수 백오프로 재연결을 시도하고, `auth.ok`를 받으면 `GET /api/v1/rooms/{room_id}`를 호출해 방 정보·참여자·내 설정·통역 상태·목소리 복제 상태를 복원한다.
  - 연결이 끊기거나 교체되면 이전 조회를 취소하고 뒤늦게 도착한 응답은 무시한다. 조회 중 도착한 방 이벤트는 즉시 화면에 반영하고 조회 결과에도 수신 순서대로 다시 적용한다.

계약 예시는 [`contracts/websocket/`](../../contracts/websocket/)에 둔다.
