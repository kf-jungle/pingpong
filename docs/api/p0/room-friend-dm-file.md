# P0 요청·응답: 방·초대·친구·DM·파일 (영민, 24개)

> 팀 노션 문서(2026-12-24 16:54 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 24개다.

> 방 생성과 초대 입장의 약관 확인(`notice_version`, `terms_accepted`)은 2026-12-28 PP-14에서 추가했다. 오류와 구버전 처리는 [최초 입장 동의 이력](../../room-entry.md#최초-입장-동의-이력)을 참고한다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| POST | `/rooms` | 파티방 생성, 초대 링크 발급 | 201 | 있음 |
| GET | `/rooms` | 공개 파티 목록 | 200 | 있음 |
| GET | `/rooms/{room_id}` | 방 상태, 참여자, 내 설정 조회 | 200 | 있음 |
| PATCH | `/rooms/{room_id}` | 공개 범위 변경 | 200 | 있음 |
| POST | `/rooms/{room_id}/invite-code` | 6자리 코드 발급·재발급 | 200 | 있음 |
| GET | `/invites/{code}` | 초대 정보 조회 | 200 | 있음 |
| POST | `/invites/{code}/join` | 초대로 방 입장 | 201 | 있음 |
| DELETE | `/rooms/{room_id}/participants/me` | 퇴장, 1:1 통화 종료 | 204 | 없음 |
| DELETE | `/rooms/{room_id}/participants/{participant_id}` | 참여자 내보내기 | 204 | 없음 |
| POST | `/friend-requests` | 친구 요청 보내기 | 201 | 있음 |
| GET | `/friend-requests` | 받은·보낸 친구 요청 목록 | 200 | 있음 |
| POST | `/friend-requests/{request_id}/accept` | 친구 요청 수락 | 200 | 있음 |
| POST | `/friend-requests/{request_id}/decline` | 친구 요청 거절 | 204 | 없음 |
| GET | `/friends` | 친구 목록 | 200 | 있음 |
| DELETE | `/friends/{user_id}` | 친구 삭제 | 204 | 없음 |
| POST | `/rooms/{room_id}/friend-invites` | 친구를 현재 방으로 초대 | 204 | 없음 |
| POST | `/dms` | 1:1·그룹 DM 생성 | 201, 200 | 있음 |
| GET | `/dms` | 최근 DM 목록 | 200 | 있음 |
| POST | `/dms/{channel_id}/hide` | DM을 목록에서 숨기기 | 204 | 없음 |
| GET | `/blocks` | 차단한 사용자 목록 | 200 | 있음 |
| PUT | `/blocks/{user_id}` | 사용자 차단 | 204 | 없음 |
| DELETE | `/blocks/{user_id}` | 차단 해제 | 204 | 없음 |
| POST | `/files` | 파일 등록, S3 업로드 주소 발급 | 201 | 있음 |
| GET | `/files/{file_id}` | 파일 다운로드 주소 조회 | 200 | 있음 |

## 방

### POST /rooms

파티방 생성, 초대 링크 발급. 인증: User

**성공**

- `201` 방 생성, 방장 입장

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 방 이름 | 명세 |
| `game` | string | O | 게임 키. `GET /games`의 `game` 값 | 명세 |
| `map` | string 또는 null | X | 맵 키. 선택하지 않으면 생략 | 명세 |
| `capacity` | integer | O | 정원. 허용 범위는 미정 | 명세 |
| `visibility` | string | O | 공개 범위. `public`, `private` | 명세 |
| `nickname` | string | O | 방에서 사용할 닉네임 | 명세 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `notice_version` | string | O | 약관 안내 버전. 지금은 `room-entry-v1` | 제안 |
| `terms_accepted` | boolean | O | 약관 동의. 반드시 `true` | 제안 |
| `consents` | `Consents` | O | 동의 항목 | 명세 |
| `consents.ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `consents.voice_sample` | boolean | O | 목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장 | 명세 |
| `consents.transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |
| `voice_sample_id` | string | X | 등록한 목소리 샘플 ID. 지금은 생략한다. 입장한 뒤 [목소리 연결 요청](../voice-sample.md)으로 연결한다 | 명세 |

```json
{
  "name": "에란겔 스쿼드",
  "game": "pubg",
  "map": "erangel",
  "capacity": 4,
  "visibility": "private",
  "nickname": "민수",
  "speak_lang": "ko",
  "listen_lang": "ko",
  "notice_version": "room-entry-v1",
  "terms_accepted": true,
  "consents": {
    "ai_processing": true,
    "voice_sample": true,
    "transcript": true
  }
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `room_id` | string | O | 방 ID. 이후 `/rooms/{room_id}` API에 사용 | 명세 |
| `participant_id` | string | O | 이 방에서 쓰는 내 참여자 ID | 명세 |
| `room_token` | string | O | 방 안 API 인증 토큰. `Authorization: Bearer`로 전송 | 명세 |
| `livekit_token` | string | O | LiveKit 연결 토큰 | 명세 |
| `invite_url` | string | O | 초대 링크 | 명세 |

```json
{
  "room_id": "r_7",
  "participant_id": "p_1",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>",
  "invite_url": "https://<서비스 주소>/i/k7Qx2m"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의하고 `voice_sample_id`를 보냄 |
| 422 | `INVALID_REQUEST` | 없는 게임·맵, 정원 범위 초과 |

**참고**

- 명세서는 로그인 사용자만 방을 만들 수 있다고 정했지만, 역할 분담 문서에는 12/30에만 게스트도 허용한다고 적혀 있다. 상위 페이지 "팀 확인이 필요한 항목" 2번 참고.

### GET /rooms

공개 파티 목록. 인증: User

**성공**

- `200` 조회 성공. 결과가 없으면 `items`는 빈 배열

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `game` | string | X | 게임 키로 거르기 | 명세 |
| `lang` | string | X | 참여자 언어로 거르기 | 명세 |
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `limit` | integer | X | 한 번에 받을 개수. 기본값과 최댓값은 미정 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 공개 상태이고 빈자리가 있는 방 | 제안 |
| `items[].name` | string | O | 방 이름 | 명세 |
| `items[].game` | string | O | 게임 키 | 명세 |
| `items[].map` | string 또는 null | O | 맵 키. 선택하지 않으면 `null` | 명세 |
| `items[].participants` | integer | O | 현재 인원수 | 명세 |
| `items[].capacity` | integer | O | 정원 | 명세 |
| `items[].langs` | string 배열 | O | 참여자들이 쓰는 언어 | 명세 |
| `items[].invite_code` | string | O | 링크 코드. `POST /invites/{code}/join`에 사용 | 명세 |
| `next_before` | string 또는 null | O | 다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` | 제안 |

```json
{
  "items": [
    {
      "name": "에란겔 스쿼드",
      "game": "pubg",
      "map": "erangel",
      "participants": 3,
      "capacity": 4,
      "langs": ["ko", "en"],
      "invite_code": "k7Qx2m"
    }
  ],
  "next_before": null
}
```

### GET /rooms/{room_id}

방 상태, 참여자, 내 설정 조회. 인증: Participant

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `room` | `Room` | O | 방 정보 | 명세 |
| `my_participant_id` | string | O | 내 참여자 ID | 제안 |
| `invite` | object | X | 초대 정보. `room_code_view` 권한이 있는 참여자(기본은 방장)에게만 포함 | 명세 |
| `invite.invite_url` | string | O | 초대 링크 | 명세 |
| `invite.room_code` | string 또는 null | O | 현재 유효한 6자리 코드. 발급 전이면 `null` | 명세 |
| `participants` | object 배열 | O | 현재 참여자 | 명세 |
| `participants[].participant_id` | string | O | 참여자 ID | 명세 |
| `participants[].number` | integer | O | 방 안에서 쓰는 참여자 번호 | 명세 |
| `participants[].nickname` | string | O | 닉네임 | 명세 |
| `participants[].speak_lang` | string | O | 발화 언어 | 명세 |
| `my_settings` | `Settings` | O | 내 통역 설정 | 명세 |
| `interpretation_status` | object | O | 통역 상태 | 명세(검토 중) |
| `interpretation_status.state` | string | O | `ok`, `failed`, `recovered` | 명세(검토 중) |
| `interpretation_status.stage` | string 또는 null | O | 문제가 생긴 단계. `stt`, `translation`, `tts`, `worker`(워커 미입장·이탈). 정상이면 `null` | 명세(검토 중) |
| `voice_clone_status` | object 또는 null | O | 내 목소리 복제 상태. 등록한 샘플이 없으면 `null` | 명세(검토 중) |
| `voice_clone_status.voice_sample_id` | string | O | 목소리 샘플 ID | 명세(검토 중) |
| `voice_clone_status.state` | string | O | `collecting`, `ready`, `failed` | 명세(검토 중) |
| `voice_clone_status.attempt` | integer | O | 시도 횟수. 1~5 | 명세(검토 중) |
| `voice_clone_status.reason` | string 또는 null | O | 실패 사유. 실패하지 않았으면 `null` | 명세(검토 중) |

```json
{
  "room": {
    "name": "에란겔 스쿼드",
    "game": "pubg",
    "map": "erangel",
    "capacity": 4,
    "visibility": "private",
    "permissions": {
      "room_code_view": "host",
      "glossary_edit": "all"
    },
    "host_participant_id": "p_1"
  },
  "my_participant_id": "p_1",
  "invite": {
    "invite_url": "https://<서비스 주소>/i/k7Qx2m",
    "room_code": "482913"
  },
  "participants": [
    {
      "participant_id": "p_1",
      "number": 1,
      "nickname": "민수",
      "speak_lang": "ko"
    },
    {
      "participant_id": "p_2",
      "number": 2,
      "nickname": "Emma",
      "speak_lang": "en"
    }
  ],
  "my_settings": {
    "speak_lang": "ko",
    "listen_lang": "ko",
    "interpretation_on": true,
    "voice_clone_on": true
  },
  "interpretation_status": {
    "state": "ok",
    "stage": null
  },
  "voice_clone_status": {
    "voice_sample_id": "vs_123",
    "state": "ready",
    "attempt": 1,
    "reason": null
  }
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐) |
| 403 | `FORBIDDEN` | 토큰은 남아 있지만 이미 퇴장했거나 내보내진 참여자 |
| 404 | `NOT_FOUND` | 방이 없음 |

**참고**

- 입장 직후와 재연결했을 때 호출해 화면을 맞춘다. 끊긴 동안의 WebSocket 이벤트는 다시 보내지 않는다.

### PATCH /rooms/{room_id}

공개 범위 변경. 인증: Host

**성공**

- `200` 변경한 방 정보 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `visibility` | string | X | 공개 범위. `public`, `private` | 명세 |

```json
{
  "visibility": "public"
}
```

**응답**

`Room` 객체를 반환한다.

```json
{
  "name": "에란겔 스쿼드",
  "game": "pubg",
  "map": "erangel",
  "capacity": 4,
  "visibility": "public",
  "permissions": {
    "room_code_view": "host",
    "glossary_edit": "all"
  },
  "host_participant_id": "p_1"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 방장이 아님 |

**참고**

- P0는 `visibility`만 받는다. 게임, 맵, 용어 팩, `permissions` 변경은 P1이다.
- 방 전체에 WebSocket `room.updated`를 보낸다. `private`로 바꾸면 공개 목록에서만 숨기고 기존 초대는 유지한다.

## 초대와 입장·퇴장

### POST /rooms/{room_id}/invite-code

6자리 코드 발급·재발급. 인증: Host

**성공**

- `200` 새 코드 발급

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `room_code` | string | O | 6자리 코드. 앞자리 0을 유지하는 문자열 | 명세 |

```json
{
  "room_code": "042731"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 방장이 아님 |

**참고**

- 요청 본문은 없다. 다시 발급하면 이전 6자리 코드만 만료되고 초대 링크는 유지된다.

### GET /invites/{code}

초대 정보 조회. 인증: Public

**성공**

- `200` 유효한 초대

**응답**

`RoomSummary` 객체를 반환한다.

```json
{
  "name": "에란겔 스쿼드",
  "game": "pubg",
  "map": "erangel",
  "participants": 3,
  "capacity": 4,
  "langs": ["ko", "en"]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |
| 410 | `INVITE_EXPIRED` | 만료된 초대, 종료된 방 |
| 429 | `TOO_MANY_REQUESTS` | 짧은 시간에 너무 많이 조회함 |

**참고**

- `{code}`에는 링크 코드와 6자리 코드를 모두 쓸 수 있다.
- 로그인 없이 조회하므로 참여자 닉네임과 ID는 넣지 않는다.
- 정원이 찬 방도 200을 반환한다. 화면은 `participants`와 `capacity`를 비교해 안내하고, `ROOM_FULL`은 입장 요청에서 반환한다.

### POST /invites/{code}/join

초대로 방 입장. 인증: Public

**성공**

- `201` 참여자 생성, 토큰 발급

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | O | 방에서 사용할 닉네임 | 명세 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `notice_version` | string | O | 약관 안내 버전. 지금은 `room-entry-v1` | 제안 |
| `terms_accepted` | boolean | O | 약관 동의. 반드시 `true` | 제안 |
| `consents` | `Consents` | O | 동의 항목 | 명세 |
| `consents.ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `consents.voice_sample` | boolean | O | 목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장 | 명세 |
| `consents.transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |
| `voice_sample_id` | string | X | 등록한 목소리 샘플 ID. 지금은 생략한다. 입장한 뒤 [목소리 연결 요청](../voice-sample.md)으로 연결한다 | 명세 |

```json
{
  "nickname": "손님",
  "speak_lang": "ko",
  "listen_lang": "en",
  "notice_version": "room-entry-v1",
  "terms_accepted": true,
  "consents": {
    "ai_processing": true,
    "voice_sample": false,
    "transcript": false
  }
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `room_id` | string | O | 방 ID. 이후 `/rooms/{room_id}` API에 사용 | 명세 |
| `participant_id` | string | O | 이 방에서 쓰는 내 참여자 ID | 명세 |
| `room_token` | string | O | 방 안 API 인증 토큰. `Authorization: Bearer`로 전송 | 명세 |
| `livekit_token` | string | O | LiveKit 연결 토큰 | 명세 |

```json
{
  "room_id": "r_7",
  "participant_id": "p_2",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |
| 410 | `INVITE_EXPIRED` | 만료된 초대, 종료된 방 |
| 409 | `ROOM_FULL` | 정원이 참 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의하고 `voice_sample_id`를 보냄 |
| 403 | `FORBIDDEN` | 방장이 내보낸 회원의 재입장 |
| 429 | `TOO_MANY_REQUESTS` | 짧은 시간에 너무 많이 시도함 |

**참고**

- 방 전체에 WebSocket `participant.joined`를 보낸다.
- 목소리 복제가 끝나기를 기다리지 않고 입장한다. 준비되기 전에는 기본 음성을 쓰고, 진행 상태는 WebSocket `voice_clone.status`로 알린다.

### DELETE /rooms/{room_id}/participants/me

퇴장, 1:1 통화 종료. 인증: Participant

**성공**

- `204` 퇴장 완료. 응답 본문 없음

**참고**

- 방 전체에 WebSocket `participant.left`를 보낸다. 1:1 통화면 상대에게 `call.ended`(`reason: hung_up`)를 보낸다.
- 파티방은 마지막 참여자가 나가면 방과 임시 기록을 삭제한다.

### DELETE /rooms/{room_id}/participants/{participant_id}

참여자 내보내기. 인증: Host

**성공**

- `204` 내보내기 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 방장이 아님 |
| 404 | `NOT_FOUND` | 방에 없는 참여자 |

**참고**

- 대상의 `room_token`을 무효로 하고 LiveKit 연결을 끊는다. 방 전체와 대상에게 `participant.left`(`reason: removed`)를 보낸다.
- 회원은 같은 방에 다시 들어올 수 없다. 게스트를 내보내면 초대 링크와 6자리 코드를 모두 바꾸며, 방장은 `GET /rooms/{room_id}`로 새 코드를 확인한다.

## 친구

### POST /friend-requests

친구 요청 보내기. 인증: User

**성공**

- `201` 친구 요청 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | O | 상대 닉네임 | 명세 |
| `tag` | string | O | 상대 식별번호 4자리 | 명세 |

```json
{
  "nickname": "Emma",
  "tag": "1183"
}
```

**응답**

`FriendRequest` 객체를 반환한다.

```json
{
  "request_id": "fr_1",
  "from_user": {
    "user_id": "u_1",
    "nickname": "민수",
    "tag": "0427",
    "avatar_url": null
  },
  "to_user": {
    "user_id": "u_2",
    "nickname": "Emma",
    "tag": "1183",
    "avatar_url": null
  },
  "created_at": "2026-12-30T12:00:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `USER_NOT_FOUND` | 닉네임과 식별번호가 일치하는 사용자가 없음 |
| 409 | `ALREADY_FRIENDS` | 이미 친구임 |
| 403 | `CANNOT_MESSAGE` | 상대에게 요청할 수 없음. 차단 여부는 알리지 않음 |

**참고**

- 상대에게 WebSocket `friend.requested`를 보낸다.

### GET /friend-requests

받은·보낸 친구 요청 목록. 인증: User

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `received` | `FriendRequest` 배열 | O | 받은 요청. 없으면 빈 배열 | 제안 |
| `sent` | `FriendRequest` 배열 | O | 보낸 요청. 없으면 빈 배열 | 제안 |

```json
{
  "received": [],
  "sent": [
    {
      "request_id": "fr_1",
      "from_user": {
        "user_id": "u_1",
        "nickname": "민수",
        "tag": "0427",
        "avatar_url": null
      },
      "to_user": {
        "user_id": "u_2",
        "nickname": "Emma",
        "tag": "1183",
        "avatar_url": null
      },
      "created_at": "2026-12-30T12:00:00Z"
    }
  ]
}
```

### POST /friend-requests/{request_id}/accept

친구 요청 수락. 인증: 수신자

**성공**

- `200` 새 친구 정보 반환

**응답**

`User` 객체를 반환한다.

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "status": "online"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 없거나 이미 처리한 요청 |

**참고**

- 요청 본문은 없다. 두 사용자에게 WebSocket `friend.updated`(`state: added`)를 보낸다.

### POST /friend-requests/{request_id}/decline

친구 요청 거절. 인증: 수신자

**성공**

- `204` 거절 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 없거나 이미 처리한 요청 |

**참고**

- 요청 본문은 없다.

### GET /friends

친구 목록. 인증: User

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `User` 배열 | O | 친구. `status`를 포함 | 제안 |

```json
{
  "items": [
    {
      "user_id": "u_2",
      "nickname": "Emma",
      "tag": "1183",
      "avatar_url": null,
      "status": "online"
    }
  ]
}
```

### DELETE /friends/{user_id}

친구 삭제. 인증: User

**성공**

- `204` 삭제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 친구가 아님 |

**참고**

- 두 사용자에게 WebSocket `friend.updated`(`state: removed`)를 보낸다.

### POST /rooms/{room_id}/friend-invites

친구를 현재 방으로 초대. 인증: Participant(User)

**성공**

- `204` 초대 전송. 응답 본문 없음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_id` | string | O | 초대할 친구의 사용자 ID | 제안 |

```json
{
  "user_id": "u_2"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `USER_NOT_FOUND` | 없는 사용자 |
| 403 | `CANNOT_MESSAGE` | 초대할 수 없는 상대. 차단 여부는 알리지 않음 |

**참고**

- 친구에게 WebSocket `room.invited`를 보낸다. 이벤트에 초대 링크가 들어 있다.

## DM과 차단

### POST /dms

1:1·그룹 DM 생성. 인증: User

**성공**

- `201` 새 DM 생성
- `200` 같은 상대와의 기존 1:1 DM 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_ids` | string 배열 | O | 나를 제외한 참여자의 사용자 ID. 1명이면 1:1, 2명 이상이면 그룹 | 제안 |

```json
{
  "user_ids": ["u_2"]
}
```

**응답**

`Dm` 객체를 반환한다.

```json
{
  "channel_id": "c_9",
  "type": "direct",
  "members": [
    {
      "user_id": "u_1",
      "nickname": "민수",
      "tag": "0427",
      "avatar_url": null
    },
    {
      "user_id": "u_2",
      "nickname": "Emma",
      "tag": "1183",
      "avatar_url": null
    }
  ],
  "last_message": null
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `USER_NOT_FOUND` | 없는 사용자가 있음 |
| 403 | `CANNOT_MESSAGE` | 대화할 수 없는 상대가 있음. 차단 여부는 알리지 않음 |

### GET /dms

최근 DM 목록. 인증: User

**성공**

- `200` 조회 성공

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `limit` | integer | X | 한 번에 받을 개수. 기본값과 최댓값은 미정 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Dm` 배열 | O | 최근 대화 순. 숨긴 DM은 제외 | 제안 |
| `next_before` | string 또는 null | O | 다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` | 제안 |

```json
{
  "items": [
    {
      "channel_id": "c_9",
      "type": "direct",
      "members": [
        {
          "user_id": "u_1",
          "nickname": "민수",
          "tag": "0427",
          "avatar_url": null
        },
        {
          "user_id": "u_2",
          "nickname": "Emma",
          "tag": "1183",
          "avatar_url": null
        }
      ],
      "last_message": {
        "message_id": "m_1",
        "channel_id": "c_9",
        "author": {
          "user_id": "u_1",
          "nickname": "민수"
        },
        "text": "다음 판 갈까요?",
        "lang": "ko",
        "reply_to_id": null,
        "thread_root_id": null,
        "files": [],
        "reactions": [],
        "pinned": false,
        "edited_at": null,
        "created_at": "2026-12-30T12:00:00Z"
      }
    }
  ],
  "next_before": null
}
```

### POST /dms/{channel_id}/hide

DM을 목록에서 숨기기. 인증: DM 참여자

**성공**

- `204` 숨김 완료. 응답 본문 없음

**참고**

- 요청 본문은 없다. 내 목록에서만 숨기고 대화 내용은 지우지 않는다.

### GET /blocks

차단한 사용자 목록. 인증: User

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `User` 배열 | O | 차단한 사용자. `status`는 넣지 않음 | 제안 |

```json
{
  "items": [
    {
      "user_id": "u_2",
      "nickname": "Emma",
      "tag": "1183",
      "avatar_url": null
    }
  ]
}
```

### PUT /blocks/{user_id}

사용자 차단. 인증: User

**성공**

- `204` 차단 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `USER_NOT_FOUND` | 없는 사용자 |

**참고**

- 요청 본문은 없다. 이미 차단한 사용자여도 204를 반환한다.

### DELETE /blocks/{user_id}

차단 해제. 인증: User

**성공**

- `204` 해제 완료. 응답 본문 없음

**참고**

- 차단하지 않은 사용자여도 204를 반환한다.

## 파일

### POST /files

파일 등록, S3 업로드 주소 발급. 인증: User

**성공**

- `201` 파일 정보 등록. 아직 업로드된 상태는 아님

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `file_name` | string | O | 파일 이름 | 명세(검토 중) |
| `content_type` | string | O | MIME 형식 | 명세(검토 중) |
| `size_bytes` | integer | O | 파일 크기(바이트) | 명세(검토 중) |

```json
{
  "file_name": "route.png",
  "content_type": "image/png",
  "size_bytes": 182044
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `file_id` | string | O | 파일 ID. 메시지 전송의 `file_ids`에 사용 | 명세(검토 중) |
| `upload_url` | string | O | S3 업로드용 서명 URL(Presigned URL) | 명세(검토 중) |
| `expires_at` | string(UTC 시각) | O | 업로드 주소 만료 시각 | 명세(검토 중) |

```json
{
  "file_id": "f_1",
  "upload_url": "<S3 업로드 주소>",
  "expires_at": "2026-12-30T12:10:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 413 | `FILE_TOO_LARGE` | 파일 크기 한도 초과 |
| 422 | `INVALID_REQUEST` | 허용하지 않는 파일 형식 |

**참고**

- 브라우저가 `upload_url`에 `PUT`으로 파일을 직접 올린다. `Content-Type`은 요청에 적은 `content_type`과 같아야 한다. [Amazon S3 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
- 서버는 메시지에 첨부할 때 소유자, 업로드 여부, 실제 크기를 확인한다. 확인에 실패했을 때의 응답은 상위 페이지 "팀 확인이 필요한 항목" 8번 참고.

### GET /files/{file_id}

파일 다운로드 주소 조회. 인증: Channel

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `file_id` | string | O | 파일 ID | 명세(검토 중) |
| `file_name` | string | O | 원래 파일 이름 | 명세(검토 중) |
| `content_type` | string | O | MIME 형식 | 명세(검토 중) |
| `size_bytes` | integer | O | 파일 크기(바이트) | 명세(검토 중) |
| `status` | string | O | 검사 상태. `pending`(검사 전), `ready`(다운로드 가능), `rejected`(차단) | 제안 |
| `download_url` | string 또는 null | O | S3 다운로드용 서명 URL. `status`가 `ready`가 아니면 `null` | 제안 |
| `expires_at` | string(UTC 시각) 또는 null | O | 다운로드 주소 만료 시각. 주소가 없으면 `null` | 제안 |

```json
{
  "file_id": "f_1",
  "file_name": "route.png",
  "content_type": "image/png",
  "size_bytes": 182044,
  "status": "ready",
  "download_url": "<S3 다운로드 주소>",
  "expires_at": "2026-12-30T12:10:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 파일이 있는 채널에 접근할 수 없음 |
| 404 | `NOT_FOUND` | 없는 파일 |

**참고**

- 검사 전이거나 차단된 파일도 200을 반환하고, 화면은 `status`로 상태를 구분한다.
