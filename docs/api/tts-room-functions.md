# TTS·입장 함수 입출력 형식

> 상태: 제안 (2026-12-24, 지호). 통역 워커가 부르는 TTS 함수와, Spring Boot 안에서 지호와 영민의 코드가 서로 부르는 입장 함수의 형식이다. 노션 사본이 아니다.

## 1. 표시

| 근거 | 뜻 |
|---|---|
| 명세 | `docs/api/`의 팀 명세 사본에 있는 값 |
| 제안 | 담당자가 제안하는 값. 확정 전 |
| 추측 | 근거 문서 없이 채운 값. 확정된 사실이 아니다 |
| 미정 | 값이 없다. [8장](#8-미정)에 모았다 |

- 규칙은 `T`(TTS), `C`(취소), `S`(방 상태), `R`(입장), `X`(문서 사이의 조건), `U`(미정)로 시작하는 번호로 가리킨다.
- 필드의 "필수"가 `O`면 항상 보낸다. 값이 없을 수 있는 필드는 타입에 `null`을 적었다.

## 2. 함수 목록

| 함수 | 하는 일 | 만드는 사람 | 부르는 쪽 | 실행되는 곳 | 형식의 근거 |
|---|---|---|---|---|:-:|
| [TTS 합성](#41-tts-합성) (이름 미정) | 번역문을 음성으로 만든다 | 영민 | 통역 워커(지호) | `ai-worker/` (Python) | 제안 |
| [`cancel`](#42-cancel) | 재생 전인 발화를 버린다 | 영민 | 통역 워커(지호) | `ai-worker/` (Python) | 추측 |
| [`currentUser`](#61-currentuser) | 요청한 사람을 확인한다 | 지호 | 입장 처리(영민) | `backend/` (Java) | 추측 |
| [`issueTokens`](#62-issuetokens) | 입장에 필요한 토큰을 발급한다 | 지호 | 입장 처리(영민) | `backend/` (Java) | 추측 |
| [`isActive`](#63-isactive) | 지금 방에 있는 참여자인지 확인한다 | 영민 | 없음. 유지할지 논의 중 (U11) | `backend/` (Java) | 추측 |
| [`handlePresence`](#64-handlepresence) | LiveKit의 입장·퇴장 알림을 반영한다 | 영민 | 웹훅 처리(지호) | `backend/` (Java) | 추측 |
| [`disconnect`](#65-disconnect) (12/27 예정) | 참여자의 연결을 끊는다 | 지호 | 퇴장·내보내기 처리(영민) | `backend/` (Java) | 추측 |
| [`RoomTokenService.find`](#66-room_token으로-참여자-찾기) | `room_token`으로 참여자를 찾는다 | 지호 | REST 인증 필터(지호), WebSocket 연결 처리(소희) | `backend/` (Java) | 제안 |

## 3. 호출 순서

| 흐름 | 순서 |
|---|---|
| 통역 | 말끝 판단과 `sequence` 매기기(지호) → STT(상철) → 언어마다 번역 한 번(상철) → 언어마다 TTS 합성 한 번(영민) → 재생(영민) |
| 취소 | STT 출력의 `is_cancel`이 `true` → 워커가 같은 사람의 바로 앞 발화 ID를 찾음(지호) → `cancel`(영민) |
| 입장 | 입장 요청 → `currentUser`(지호) → 참여자 저장(영민) → `issueTokens`(지호) → 입장 응답(영민) |
| 토큰 재발급 | 재발급 요청 → `room_token` 확인(지호) → LiveKit 토큰 발급(지호) |
| 연결 끊김 | LiveKit 웹훅 → 서명 확인과 중복 거르기(지호) → `handlePresence`(영민) |
| 퇴장·내보내기 | 퇴장 요청 → `room_token` 확인(지호) → 참여자 상태 변경(영민) → `disconnect`(지호). 12/27 전에는 `revoke`(R12) |

## 4. TTS 함수

### 4.1 TTS 합성

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 발화 ID | 제안 |
| `participant_id` | string | O | 말한 사람의 참여자 ID | 제안 |
| `sequence` | integer | O | 방 안에서 말한 순서 번호 (T8) | 제안 |
| `target_lang` | string | O | 합성할 언어. `ko`, `en`, `ja`, `zh` | 제안 |
| `text` | string | O | 번역문. 빈 문자열은 보내지 않는다 | 제안 |
| `is_urgent` | boolean | O | 긴급한 말인지 | 제안 |
| `is_cancel` | boolean | O | 앞 지시를 거두는 말인지 | 제안 |
| `voice_sample_id` | string 또는 null | O | 화자의 목소리 샘플 ID. 복제를 껐거나 준비되지 않았으면 `null` | 제안 |
| `default_voice_id` | string | O | 화자의 기본 음성 ID | 제안 |

출력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 입력과 같은 값 | 제안 |
| `participant_id` | string | O | 입력과 같은 값 | 제안 |
| `target_lang` | string | O | 입력과 같은 값 | 제안 |
| `sample_rate_hz` | integer 또는 null | O | 음성의 샘플레이트. 성공이면 `24000`, 실패면 `null` | 제안 |
| `is_urgent` | boolean | O | 입력과 같은 값 | 제안 |
| `is_cancel` | boolean | O | 입력과 같은 값 | 제안 |
| `duration_ms` | integer | O | 호출부터 첫 음성 조각까지 걸린 시간(ms) | 제안 |
| `error_code` | string 또는 null | O | 실패 이유. 성공이면 `null` | 제안 |

음성은 JSON에 넣지 않고 출력과 따로 전달한다. 받는 쪽은 T7의 재생기다.

| 항목 | 값 | 근거 |
|---|---|:-:|
| 전달 방식 | 만들어지는 대로 조각으로 나누어 전달 | 제안 |
| 샘플레이트 | 24kHz | 제안 |
| 채널 | 모노 | 제안 |
| 표본 형식 | 16비트 PCM (signed, little-endian) | 제안 |

오류

| `error_code` | 조건 | 근거 |
|---|---|:-:|
| `TTS_TIMEOUT` | 제한 시간 안에 첫 음성 조각이 나오지 않음 | 제안 |
| `TTS_FAILED` | 그 밖의 실패 | 제안 |

규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| T1 | 듣는 사람마다가 아니라 목표 언어마다 한 번 부른다. 같은 언어를 듣는 사람들에게 나누는 일은 TTS 쪽이 한다 | 제안 |
| T2 | 번역 출력의 `error_code`가 `null`이 아니면 부르지 않는다 | 제안 |
| T3 | `voice_sample_id`가 `null`이면 처음부터 `default_voice_id`의 음성으로 합성한다. 복제 음성 합성이 첫 조각 전에 실패하고 제한 시간이 남아 있으면 같은 호출에서 `default_voice_id`로 한 번만 다시 합성한다 ([PR #135](https://github.com/kf-jungle/pingpong/pull/135)의 V5, V6). 두 합성은 제한 시간 하나를 함께 쓰고, 값은 U2에서 정한다 | 제안 |
| T4 | 기본 음성 합성이 첫 조각 전에 실패하면 다시 합성하지 않고, 음성 없이 `error_code`를 채워 돌려준다. T3에 따라 다시 합성한 경우와, 복제 음성 합성이 첫 조각 전에 실패했는데 남은 시간이 없는 경우도 같다. 이때 `duration_ms`는 호출부터 실패할 때까지 걸린 시간이다 (추측) | 제안 |
| T5 | 조각을 보내던 중에 실패하면 전달을 멈추고 `TTS_FAILED` 오류를 낸다. 그 발화의 남은 조각은 워커가 아니라 재생 쪽(영민)이 버린다 (팀 노션 "TTS와 목소리 복제 상세 설계" 05항). 조각을 넘기는 방법은 T7을 따른다 | 제안 |
| T6 | 실패했을 때 원음으로 바꿀지는 워커가 정한다 | 제안 |
| T7 | 방마다 재생기 하나를 두고, 재생기는 듣는 사람마다 재생 대기열을 관리한다. TTS는 음성 조각을 재생기에 넘긴다 | 제안 |
| T8 | `sequence`는 워커가 발화마다 매기는 번호다. 방 안의 모든 사람이 번호 하나를 이어서 쓰고, 말을 시작한 순서대로 1부터 1씩 커진다 (매기는 방법은 추측). 같은 발화를 여러 언어로 합성할 때는 같은 번호를 보낸다 | 제안 |
| T9 | 재생은 합성이 끝난 순서가 아니라 `sequence` 순서로 한다. 긴급한 말은 재생 대기열 맨 앞에 넣는다 (추측) | 제안 |
| T10 | `sequence`에는 빈 번호가 생길 수 있다. 번역이 실패했거나(T2) 취소됐거나(C2) 듣는 언어와 같아서 번역하지 않은 발화는 합성 음성이 없다 | 추측 |
| T11 | 워커는 음성을 받지 않고 출력의 `duration_ms`와 `error_code`로 결과만 확인한다 | 추측 |

입력 예시

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "sequence": 1,
  "target_lang": "en",
  "text": "Don't confirm the kill, let's move.",
  "is_urgent": false,
  "is_cancel": false,
  "voice_sample_id": "vs_123",
  "default_voice_id": "default_01"
}
```

출력 예시: 성공

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "target_lang": "en",
  "sample_rate_hz": 24000,
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 150,
  "error_code": null
}
```

출력 예시: 실패

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "target_lang": "en",
  "sample_rate_hz": null,
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 1000,
  "error_code": "TTS_TIMEOUT"
}
```

### 4.2 `cancel`

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 버릴 발화 ID. 취소하는 말 자신의 ID가 아니다 | 추측 |

출력: 없음

규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| C1 | 워커는 STT 출력의 `is_cancel`이 `true`면 번역을 기다리지 않고 부른다 | 추측 |
| C2 | 그 발화를 모든 목표 언어의 합성과 재생 대기열에서 버린다 | 추측 |
| C3 | 이미 재생한 말은 그대로 둔다 | 제안 |
| C4 | 버린 발화의 번역이나 합성이 나중에 끝나도 재생하지 않는다 | 제안 |

입력 예시

```json
{ "utterance_id": "u_1" }
```

## 5. Redis 방 상태에 더하는 필드

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `participants[].default_voice_id` | string | O | 참여자의 기본 음성 ID | 제안 |

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| S1 | API 서버만 쓰고 워커는 읽기만 한다 | 명세 |
| S2 | 워커는 이 값을 바꾸거나 만들지 않고 TTS 입력의 `default_voice_id`로 넘긴다 | 제안 |
| S3 | API 서버가 입장 처리 때 참여자 번호로 값을 정해 저장한다 ([PR #135](https://github.com/kf-jungle/pingpong/pull/135)의 V1~V3) | 제안 |

`participants[]` 항목의 일부

```json
{
  "participant_id": "p_1",
  "voice_clone_on": true,
  "voice_sample_id": "vs_123",
  "default_voice_id": "default_01"
}
```

## 6. 입장 함수

같은 서버 안에서 부르는 Java 함수라 JSON을 전송하지 않는다. JSON 예시는 Mock 데이터와 테스트에 쓴다. Java 코드에서는 `roomId`처럼 `camelCase`로 쓴다.

이 장의 함수 이름, 필드, 타입, 값의 근거는 따로 적지 않으면 모두 추측이다.

공통 규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R1 | LiveKit 방 이름은 `room_id`, 참여자 `identity`는 `participant_id`와 같다 | 명세 |
| R2 | 방 생성과 입장 API의 응답에는 `room_id`, `participant_id`, `room_token`, `livekit_token`이 들어 있다 | 명세 |

### 6.1 `currentUser`

입력: 현재 HTTP 요청

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `type` | string | O | `MEMBER`(회원), `GUEST`(게스트) |
| `user_id` | string 또는 null | O | 회원 ID. 게스트면 `null` |
| `guest_id` | string 또는 null | O | 게스트 ID. 회원이면 `null` |

| 번호 | 규칙 |
|---|---|
| R3 | 참여자를 저장하기 전에 부른다 |
| R4 | `user_id`와 `guest_id` 중 하나만 값이 있다 |

출력 예시: 회원

```json
{ "type": "MEMBER", "user_id": "u_2", "guest_id": null }
```

출력 예시: 게스트

```json
{ "type": "GUEST", "user_id": null, "guest_id": "g_1" }
```

### 6.2 `issueTokens`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 저장한 참여자 ID |

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_token` | string | O | 방 안 API 인증 토큰. `Authorization: Bearer`로 보낸다 |
| `livekit_token` | string | O | LiveKit 접속 토큰 |

| 번호 | 규칙 |
|---|---|
| R5 | 참여자를 저장한 뒤에 부른다 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

출력 예시

```json
{ "room_token": "<room_token>", "livekit_token": "<livekit_token>" }
```

### 6.3 `isActive`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 확인할 참여자 ID |

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `active` | boolean | O | 지금 방에 있으면 `true`. 퇴장했거나 내보낸 사람이면 `false` |

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R6 | [PR #141](https://github.com/kf-jungle/pingpong/pull/141)는 부르지 않는다. LiveKit 토큰을 다시 발급할 때 `room_token`이 유효한지만 확인하고, 퇴장했거나 내보낸 사람의 `room_token`은 `revoke`(R12)로 무효가 된다. DB에 퇴장을 저장한 뒤 `revoke`가 실패하면 나간 사람의 `room_token`이 최대 24시간 유효하게 남는다. 이 함수를 유지할지는 U11에서 정한다 | 제안 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

출력 예시

```json
{ "active": true }
```

### 6.4 `handlePresence`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 들어오거나 나간 참여자 ID |
| `event` | string | O | `JOINED`(입장), `LEFT`(퇴장) |
| `occurred_at` | string | O | 일이 일어난 시각. UTC ISO 8601 |

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `changed` | boolean | O | 참여자 상태가 바뀌었으면 `true` |

| 번호 | 규칙 |
|---|---|
| R7 | 이미 나간 사람이면 아무것도 바꾸지 않고 `false`를 돌려준다 |
| R8 | 서명을 확인하고 같은 `id`의 웹훅을 거르는 일은 부르기 전에 지호 쪽에서 끝낸다 |
| R9 | 통역 워커의 입장·퇴장은 지호 쪽에서 거르고 넘기지 않는다 |
| R10 | 퇴장 API와 웹훅이 함께 와도 인원은 한 번만 바뀐다 |

입력 예시

```json
{
  "room_id": "r_7",
  "participant_id": "p_1",
  "event": "LEFT",
  "occurred_at": "2026-12-30T12:00:00Z"
}
```

출력 예시

```json
{ "changed": true }
```

### 6.5 `disconnect`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 연결을 끊을 참여자 ID |

출력: 없음

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R11 | LiveKit 연결을 끊고 그 참여자의 `room_token`도 무효로 한다 | 추측 |
| R12 | `disconnect`는 12/27에 만들 예정이다. 그 전에는 [PR #141](https://github.com/kf-jungle/pingpong/pull/141)의 `RoomTokenService.revoke(roomId, participantId)`만 있다. `revoke`는 `room_token`만 무효로 하고 LiveKit 연결은 끊지 않는다. 퇴장, 내보내기, 연결이 끊긴 사람을 퇴장으로 확정할 때 부르고, 잠깐 끊겼을 때는 부르지 않는다 | 제안 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

### 6.6 `room_token`으로 참여자 찾기

방에 들어간 뒤의 요청에서 보낸 사람을 확인한다. [PR #141](https://github.com/kf-jungle/pingpong/pull/141)에 있는 코드이며, 이 절의 근거는 모두 제안이다.

입력

| 요청 | 참여자를 찾는 방법 |
|---|---|
| REST `/api/v1/rooms/{room_id}/**` (`/api/v1/rooms/draft` 제외) | 컨트롤러 메서드에서 `@AuthenticationPrincipal RoomParticipant`로 받는다 |
| WebSocket `/ws/rooms/{room_id}` | `RoomTokenService.find(token)`에 `room_token`을 넣어 부른다. 브라우저가 토큰을 전달하는 방법은 정해지지 않았다 ([`websocket.md`](websocket.md) 5장) |

출력: `RoomParticipant`. `find`는 `Optional<RoomParticipant>`를 돌려주며, 토큰이 유효하지 않으면 비어 있다.

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 토큰을 발급한 방 ID |
| `participant_id` | string | O | 토큰을 발급받은 참여자 ID |

| 번호 | 규칙 |
|---|---|
| R13 | REST는 `room_token`이 유효하고 토큰의 방이 주소의 `room_id`와 같은지 인증 단계에서 확인한다. 컨트롤러는 다시 비교하지 않는다 |
| R14 | `find`는 방을 비교하지 않는다. WebSocket 연결을 처리하는 쪽이 `roomId`를 주소의 방과 비교하고, 다르거나 `find`의 결과가 비어 있으면 연결을 닫는다. 확인이 끝나기 전에는 아무것도 보내지 않는다 |

출력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

## 7. 다른 문서와 맞아야 하는 조건

| 번호 | 조건 | 기준 문서 |
|---|---|---|
| X1 | TTS 입력은 번역 출력에서 `duration_ms`와 `error_code`를 빼고 `sequence`, `voice_sample_id`, `default_voice_id`를 더한 것과 같다 | [`stt-translation.md`](stt-translation.md) 2장 |
| X2 | T1은 결정 4번, C1~C4는 결정 5번, T2와 T6은 결정 6번과 맞는다 | [`stt-translation.md`](stt-translation.md) 3장 |
| X3 | TTS 입력의 `voice_sample_id`는 방 상태의 `participants[].voice_sample_id`에서 온다. `voice_clone_on`이 `false`면 워커가 `null`로 바꿔 보낸다 | [`ai-interface.md`](ai-interface.md) 4장 |
| X4 | `participants[].default_voice_id`를 더해도 방 상태의 기존 필드는 이름과 뜻이 바뀌지 않는다 | [`ai-interface.md`](ai-interface.md) 4장 |
| X5 | 방 생성과 초대 입장 API는 `currentUser`와 `issueTokens`로, 퇴장과 내보내기 API는 6.6절의 참여자 확인과 `disconnect`로 만들 수 있다 | [`p0/room-friend-dm-file.md`](p0/room-friend-dm-file.md) |
| X6 | LiveKit 웹훅 요청의 값으로 `handlePresence`의 입력을 모두 채울 수 있다 | [`p0/auth-profile-call.md`](p0/auth-profile-call.md) |

## 8. 미정

| 번호 | 항목 | 지금의 안 | 정하는 시점 |
|---|---|---|---|
| U1 | 연결이 끊긴 뒤 퇴장으로 보는 시간 | 웹훅은 바로 넘기고 재접속을 기다리는 일은 `handlePresence`가 맡는다 (추측) | 12/28 테스트 전 |
| U2 | TTS의 제한 시간 | 복제 음성 합성과 T3의 재합성이 제한 시간 하나를 함께 쓴다. 값은 환경 변수로 둔다 (추측) | 실제 모델의 지연을 측정한 뒤 |
| U3 | `default_voice_id`의 형식과 목록 | `default_` 뒤에 방 안 참여자 번호를 두 자리로 붙인다. `default_01`~`default_04` ([PR #135](https://github.com/kf-jungle/pingpong/pull/135)의 V1) | PR #135에서 정한다 |
| U4 | TTS 합성 함수의 이름과 Python 타입 | 없음 | 정해지지 않음 |
| U5 | 입장 함수가 실패했을 때 내는 예외 | 없음 | 정해지지 않음 |
| U6 | 품질 기록의 `stage_ms.tts`가 TTS 출력의 `duration_ms`와 같은 값인지 | `stage_ms.tts`는 "음성 합성 시간"이고, 첫 조각까지인지는 적혀 있지 않다 ([`ai-interface.md`](ai-interface.md) 5장) | 정해지지 않음 |
| U8 | 빈 `sequence`(T10)를 재생 쪽이 기다리는 방법 | 없음. 기다리기만 하면 뒤의 말이 재생되지 않는다 | 정해지지 않음 |
| U11 | `isActive`를 유지할지 | 유지하면 LiveKit 토큰을 다시 발급할 때 `room_token` 확인에 더해 부른다. 삭제하면 `revoke`가 실패했을 때 나간 사람을 막을 다른 방법이 필요하다 (R6) | 정해지지 않음 |

U7은 T7과 T11, U9는 T3과 U2, U10은 S3으로 옮겼다.
