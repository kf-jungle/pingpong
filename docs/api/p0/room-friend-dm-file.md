# P0 요청·응답: 방·초대·친구·DM·파일 (영민, 33개)

> 팀 노션 문서(2026-12-24 16:54 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 33개다. 이 중 파티 초대의 상태 조회와 코드 교환은 연동 경로 제안이다.

> 방 생성과 초대 입장의 약관 확인(`notice_version`, `terms_accepted`)은 2026-12-28 PP-14에서 추가했다. 오류와 구버전 처리는 [최초 입장 동의 이력](../../room-entry.md#최초-입장-동의-이력)을 참고한다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| POST | `/rooms` | 파티방 생성, 초대 링크 발급 | 201 | 있음 |
| GET | `/rooms` | 공개 파티 목록 | 200 | 있음 |
| GET | `/rooms/{room_id}` | 방 상태, 참여자, 내 설정 조회 | 200 | 있음 |
| PATCH | `/rooms/{room_id}` | 공개 범위, 게임, 맵 또는 서버 음성방 모집 변경 | 200 | 있음 |
| POST | `/rooms/{room_id}/invite-code` | 6자리 코드 발급·재발급 | 200 | 있음 |
| GET | `/invites/{code}` | 초대 정보 조회 | 200 | 있음 |
| POST | `/invites/{code}/join` | 초대로 방 입장 | 201 | 있음 |
| GET | `/room-sessions/current` | 기존 참여 조회 | 200 | 있음 |
| POST | `/room-sessions/resume` | 같은 참여자로 복귀 | 200 | 있음 |
| PUT | `/rooms/{room_id}/participants/me/call` | 통화 연결 또는 대기 전환 | 200 | 있음 |
| DELETE | `/rooms/{room_id}/participants/me` | 퇴장, 1:1 통화 종료 | 204 | 없음 |
| DELETE | `/rooms/{room_id}/participants/{participant_id}` | 참여자 내보내기 | 204 | 없음 |
| POST | `/friend-requests` | 친구 요청 보내기 | 201 / 200 | 있음 |
| GET | `/friend-requests` | 받은·보낸 친구 요청 목록 | 200 | 있음 |
| POST | `/friend-requests/{request_id}/accept` | 친구 요청 수락 | 200 | 있음 |
| POST | `/friend-requests/{request_id}/decline` | 친구 요청 거절 | 204 | 없음 |
| GET | `/friends` | 친구 목록 | 200 | 있음 |
| DELETE | `/friends/{user_id}` | 친구 삭제 | 204 | 없음 |
| POST | `/rooms/{room_id}/friend-invites` | 친구를 현재 방으로 초대 | 204 | 없음 |
| GET | `/room-invites/{invite_id}/status` | [최신 상태 확인 제안](../general/chat.md#room-invite) | 200 | 있음 |
| POST | `/room-invites/{invite_id}/resolve` | [참여 시 코드 교환 제안](../general/chat.md#room-invite) | 200 | 있음 |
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
| `name` | string | O | 양끝 공백을 뺀 1~26자(UTF-16 기준). NUL 금지 | 명세 |
| `game` | string | O | 게임 키. `GET /games`의 `game` 값 | 명세 |
| `map` | string 또는 null | X | 맵 키. 선택하지 않으면 생략 | 명세 |
| `capacity` | integer | O | 2~10명. [방 생성 검사](../../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java) | 명세 |
| `visibility` | string | O | 공개 범위. `public`, `private` | 명세 |
| `nickname` | string | O | 양끝 공백을 뺀 1~20자(UTF-16 기준). NUL 금지 | 명세 |
| `request_id` | string 또는 null | X | [응답 유실 복구](../../room-entry.md#생성입장-응답-유실-복구-1227-로컬-검증용)용 UUID v4. 같은 요청에만 재사용. 생략·`null`이면 복구 불가 | 현재 구현 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `notice_version` | string | O | 약관 안내 버전. 지금은 `room-entry-v7` | 제안 |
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
  "notice_version": "room-entry-v7",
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
| 403 | `FORBIDDEN` | 같은 세션으로 이미 방에 참여 중 |
| 409 | `ROOM_SESSION_CHANGED` | 이전 요청 재시도 중 기존 참여가 변경되었거나 이미 연결됨. 현재 참여를 다시 확인 |
| 409 | `IN_ROOM_ON_OTHER_DEVICE` | 회원이 다른 기기에서 방에 참여 중 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의. 회원이 [계정에서 동의](auth-profile-call.md#patch-me)를 껐으면 요청이 `true`여도 거절 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의하고 `voice_sample_id`를 보냄 |
| 422 | `INVALID_REQUEST` | 없는 게임·맵, 정원 범위 초과 |

**참고**

- 명세서는 로그인 사용자만 방을 만들 수 있다고 정했지만, 역할 분담 문서에는 12/30에만 게스트도 허용한다고 적혀 있다. 상위 페이지 "팀 확인이 필요한 항목" 2번 참고.

### GET /rooms

공개 파티 목록. 인증: User

회원 세션이 없으면 `401 LOGIN_REQUIRED`다. 공개 상태이고 활성 링크와 빈자리가 있는 방만 조회한다. 언어는 현재 참여자 중 한 명이라도 해당 언어로 말하면 일치한다. 인원과 언어 목록에는 필터와 일치하지 않는 참여자도 포함한다. 재접속 대기 중인 사람은 퇴장이 확정될 때까지 자리를 차지한다.

서버 사이드바와 중앙 모집 목록에서 `sidebar=true`를 사용한다. 이때 로그인한 회원이 이미 참여 중이거나 내보내진 방은 페이지를 나누기 전에 제외한다. 명단에는 서버가 LiveKit 연결을 확인한 뒤 아직 통화를 나가지 않은 사람을 방 안의 번호순으로 담는다. 퇴장, 재접속 대기, 복귀 예약 중인 사람은 명단에서 뺀다. 음성 참여자가 없으면 빈 배열이다. 방 인원과 정원 계산은 그대로다. 기본 조회는 명단을 반환하지 않는다.

사이드바는 `sidebar=true&summary=true`로 참여 가능한 팀 수만 받는다. 같은 필터와 참여 조건을 적용하고 `items`는 빈 배열, `next_before`는 `null`이다. 초대 코드와 음성 참여자는 돌려주지 않는다. `summary=true`에 `before` 또는 `limit`을 함께 보내거나 `sidebar=true`를 생략하면 `422 INVALID_REQUEST`다.

목록은 자리를 예약하지 않는다. 선택한 `invite_code`로 초대를 확인하고 기존 입장 절차를 거친다. 마지막 자리가 먼저 찼다면 `409 ROOM_FULL`을 받은 쪽이 목록을 다시 조회한다.

**성공**

- `200` 조회 성공. 결과가 없으면 `items`는 빈 배열

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `summary` | boolean | X | 기본 `false`. `true`이면 페이지 조건 없이 서버 메뉴용 팀 수만 조회 | 제안 |
| `sidebar` | boolean | X | 기본 `false`. `true`이면 다른 공개 파티의 음성 명단을 함께 조회 | 제안 |
| `game` | string | X | 게임 키로 거르기 | 명세 |
| `lang` | string | X | 참여자 언어로 거르기 | 명세 |
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `limit` | integer | X | 한 번에 받을 개수. 현재 구현은 기본 20개, 1~100개 허용(임시) | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `total` | integer | X | 요약 조회에서만 포함하는 참여 가능한 팀 수 | 제안 |
| `items` | object 배열 | O | 공개 상태이고 빈자리가 있는 방 | 제안 |
| `items[].name` | string | O | 방 이름 | 명세 |
| `items[].game` | string | O | 게임 키 | 명세 |
| `items[].map` | string 또는 null | O | 맵 키. 선택하지 않으면 `null` | 명세 |
| `items[].participants` | integer | O | 현재 인원수 | 명세 |
| `items[].capacity` | integer | O | 정원 | 명세 |
| `items[].langs` | string 배열 | O | 참여자들이 쓰는 언어 | 명세 |
| `items[].invite_code` | string | O | 링크 코드. `POST /invites/{code}/join`에 사용 | 명세 |
| `items[].voice_participants` | object 배열 | X | 모집 목록에서만 포함. 음성 접속이 확인된 사람 | 제안 |
| `items[].voice_participants[].number` | integer | O | 방 안의 표시 순서. 퇴장 후 재사용할 수 있음 | 제안 |
| `items[].voice_participants[].nickname` | string | O | 이 방에서 사용하는 닉네임 | 제안 |
| `items[].voice_participants[].speak_lang` | string | O | 말하기 언어 | 제안 |
| `next_before` | string 또는 null | O | 같은 필터의 다음 조회에 `before`로 그대로 보낼 값. 마지막 페이지면 `null` | 제안 |

[요약 응답 예시](../../../contracts/room/public-rooms-summary.response.json) · [모집 응답 예시](../../../contracts/room/public-rooms-sidebar.response.json) · [목록 응답 예시](../../../contracts/room/public-rooms.response.json) · 지원하지 않는 게임·언어, 잘못된 커서 또는 범위를 벗어난 개수는 `422 INVALID_REQUEST`로 거절한다.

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
| `room.voice_channel` | object | X | 서버 음성방에만 server_id, channel_id, recruitment_title, recruitment_game 포함. 모집을 마감하면 제목과 게임은 null. 초대 코드 미발급 | 현재 구현 |
| `my_participant_id` | string | O | 내 참여자 ID | 제안 |
| `invite` | object | X | 초대 정보. `room_code_view` 권한이 있는 참여자(기본은 방장)에게만 포함 | 명세 |
| `invite.invite_url` | string | O | 초대 링크 | 명세 |
| `invite.room_code` | string 또는 null | O | 현재 유효한 6자리 코드. 발급 전이면 `null` | 명세 |
| `participants` | object 배열 | O | 현재 참여자 | 명세 |
| `participants[].participant_id` | string | O | 참여자 ID | 명세 |
| `participants[].number` | integer | O | 방 안에서 쓰는 참여자 번호 | 명세 |
| `participants[].nickname` | string | O | 닉네임 | 명세 |
| `participants[].speak_lang` | string | O | 발화 언어 | 명세 |
| `my_session_version` | integer | O | 본인 참여 상태의 변경 번호. [기대 버전 범위](#임시방-복귀)와 동일 | 명세 |
| `my_consents` | `Consents` | O | 본인의 현재 동의 세 항목. 다른 참여자에게 전송하지 않는다 | 명세 |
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
  "my_session_version": 0,
  "my_consents": { "ai_processing": true, "voice_sample": false, "transcript": false },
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

공개 범위, 게임, 맵 또는 서버 음성방 모집 변경. 인증: Host

**성공**

- `200` 변경한 방 정보 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `visibility` | string | X | 공개 범위. `public`, `private`. 서버 음성방은 private 유지 | 현재 구현 |
| `game` | string | X | 게임 키. `GET /games`의 값. 서버 음성방도 바꿀 수 있고, `voice`로 되돌릴 수는 없음 | 현재 구현 |
| `map` | string 또는 null | X | 맵 키. `null`이면 맵을 고르지 않은 것으로 바꿈. 게임을 바꾸면서 생략하면 맵을 비움 | 현재 구현 |
| `recruitment_title` | string | X | 서버 음성방 방장이 모집 시작·수정 시 제목 1~26자, 마감 시 빈 문자열을 보낸다. `visibility`, `game`, `map`과 동시 사용 불가 | 현재 구현 |
| `recruitment_game` | string | X | 모집 제목과 함께 보낼 수 있는 게임 키. 생략하면 게임 지정 없이 모집하며 통화의 게임과 용어집은 그대로 유지 | 현재 구현 |

[모집 요청](../../../contracts/room/recruitment.request.json)은 서버 멤버 자격과 방장 권한을 확인한다. 마감해도 통화를 유지하고 `room.updated`로 변경 내용을 보낸다. 음성방은 인원수와 관계없이 모집할 수 있다.

```json
{
  "game": "pubg",
  "map": "erangel"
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
| 422 | `INVALID_REQUEST` | 지원하지 않는 게임이거나 그 게임에 없는 맵 |

**참고**

- 용어 팩과 `permissions` 변경은 P1이다.
- 게임이나 맵을 바꾸면 다음 발화부터 그 게임의 기본 용어를 쓴다. 앞 게임에서 등록한 방 용어는 지우지 않고 숨기며, 그 게임으로 돌아오면 다시 쓴다. 모든 게임용(`all_games`) 용어는 계속 쓴다.
- 방 정보가 바뀌면 커밋 후 방 전체에 WebSocket `room.updated`를 보낸다. `private`로 바꾸면 공개 목록에서만 숨기고 기존 초대는 유지한다. 보낸 값이 없거나 모두 현재 값과 같으면 방 정보만 반환한다.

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
| 403 | `ROOM_REENTRY_DENIED` | 방장이 내보낸 회원이 같은 계정으로 해당 방의 초대를 조회함. [오류 예시](../../../contracts/error.room_reentry_denied.json) |
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |
| 410 | `INVITE_EXPIRED` | 만료된 초대, 종료된 방 |
| 429 | `TOO_MANY_REQUESTS` | 짧은 시간에 너무 많이 조회함 |

**참고**

- `{code}`에는 링크 코드와 6자리 코드를 모두 쓸 수 있다.
- 로그인 없이 조회하므로 참여자 닉네임과 ID는 넣지 않는다.
- 만석인 방에서도 내보낸 계정에는 403을, 다른 사용자에게는 200을 반환한다. 화면은 `participants`와 `capacity`를 비교해 안내하고, `ROOM_FULL`은 입장 요청에서 반환한다.

### POST /invites/{code}/join

초대로 방 입장. 인증: Public

**성공**

- `201` 참여자 생성, 토큰 발급

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | O | 양끝 공백을 뺀 1~20자(UTF-16 기준). NUL 금지 | 명세 |
| `request_id` | string 또는 null | X | [응답 유실 복구](../../room-entry.md#생성입장-응답-유실-복구-1227-로컬-검증용)용 UUID v4. 같은 요청에만 재사용. 생략·`null`이면 복구 불가 | 현재 구현 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `notice_version` | string | O | 약관 안내 버전. 지금은 `room-entry-v7` | 제안 |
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
  "notice_version": "room-entry-v7",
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
| 409 | `ROOM_SESSION_CHANGED` | 이전 요청 재시도 중 기존 참여가 변경되었거나 이미 연결됨. 현재 참여를 다시 확인 |
| 409 | `IN_ROOM_ON_OTHER_DEVICE` | 회원이 다른 기기에서 방에 참여 중 |
| 409 | `ROOM_FULL` | 정원이 참 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의. 회원이 [계정에서 동의](auth-profile-call.md#patch-me)를 껐으면 요청이 `true`여도 거절 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의하고 `voice_sample_id`를 보냄 |
| 403 | `ROOM_REENTRY_DENIED` | 방장이 내보낸 회원이 같은 계정으로 해당 방에 다시 입장하려 함. [오류 예시](../../../contracts/error.room_reentry_denied.json) |
| 403 | `FORBIDDEN` | 같은 세션으로 이미 방에 참여 중이거나 재시도한 요청의 활성 참여자와 일치하지 않음 |
| 429 | `TOO_MANY_REQUESTS` | 짧은 시간에 너무 많이 시도함 |

**참고**

- 방 전체에 WebSocket `participant.joined`를 보낸다.
- 목소리 복제가 끝나기를 기다리지 않고 입장한다. 준비되기 전에는 기본 음성을 쓰고, 진행 상태는 WebSocket `voice_clone.status`로 알린다.

## 임시방 복귀

세 경로의 공통 접두사는 `/api/v1`이다. 브라우저는 복귀용 방 ID와 토큰을 저장소에 기록하지 않는다. 복귀를 위해 새 게스트를 발급하지 않는다. 기존에 참여한 사용자와 입장 시의 로그인 또는 게스트 세션을 함께 확인한다.

**[복귀](../../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryController.java)와 [통화 상태](../../../backend/src/main/java/com/pingpong/api/room/RoomCallStateController.java)의 공통 형식**　별도 표시가 없으면 필수이며 `null`과 생략을 허용하지 않는다. 앞서 받은 버전은 그대로 돌려보낸다.

| 경로 | 필드와 타입 | 허용값·생략 조건 |
|---|---|---|
| 현재 상태 | `state: string` | 아래 여섯 상태 중 하나. `no_session`, `none`은 이 값만 반환 |
| 현재 상태의 참여 정보 | `room_id, participant_id: string`, `session_version: integer`, `reconnect_deadline_at: string 또는 null` | 참여 정보가 있을 때 한 묶음. 기한은 UTC ISO 8601, 없으면 `null` |
| 복귀·통화 요청 | `expected_session_version: integer` | 0~9,007,199,254,740,991. Java `long`과 JS 안전 정수의 공통 범위. 문자열·소수 거부. 응답의 `session_version`도 같은 단위의 버전 번호 |
| 복귀 요청 | `expected_participant_id: string`, `confirm_transfer: boolean`, 선택 `code: string` | ID는 공백뿐인 값 금지, 최대 128자. 승인 여부는 직접 전송. 초대가 아니면 코드를 생략한다. 보낼 때는 `[A-Za-z0-9_-]{1,128}`, `null` 불가 |
| 복귀 응답 | [EntryResponse](README.md#entryresponse) + `resume_target: string`, `session_version: integer` | `room` 또는 `call`, 교체 후 버전 |
| 통화 요청·응답 | `target: string` + 요청 `participant_sid: string`, 응답 `session_version: integer` | `room` 또는 `call`. SID는 두 요청 모두 공백뿐인 값 금지, 최대 128자 |

### GET /room-sessions/current

기존 세션 쿠키로 본인의 참여 상태를 조회한다. 토큰은 교체하지 않는다. [응답 예시](../../../contracts/room/current.response.json)의 `session_version`은 사용자가 확인한 이후 참여 상태가 바뀌었는지 비교하는 값이다. `reconnect_deadline_at`은 UTC 유예 기한 또는 null이다.

| state | 화면 동작 |
|---|---|
| `no_session` | 세션이 없다. 로그인이나 초대 입장을 안내한다. |
| `none` | 현재 참여가 없다. 위 두 응답에는 state만 있다. |
| `ready` | 방 대기로 복귀할 수 있다. |
| `reconnecting` | 이전 통화가 끊겼고 복귀할 수 있다. |
| `confirm_transfer` | 기존 화면이나 통화가 활성 상태다. 이동 확인 전에는 복귀 요청을 보내지 않는다. |
| `pending` | 복귀 처리 또는 연결 확인 중이다. 잠시 후 다시 조회한다. |

### POST /room-sessions/resume

[요청 예시](../../../contracts/room/resume.request.json)의 `expected_participant_id`, `expected_session_version`, `confirm_transfer`는 모두 필수다. 자동 복귀는 `false`를 사용한다. 초대에서 복귀할 때만 문자열 `code`를 추가한다. 초대가 가리키는 방과 본인의 활성 방이 일치해야 한다. 정원과 관계없이 같은 참여자로 [두 토큰을 재발급](../../../contracts/room/resume.response.json)하고 이전 방 토큰을 무효화한다. 번호·인원·동의·통역 설정을 유지하고 입장 이벤트를 다시 보내지 않는다.

복귀한 화면은 새 방 토큰으로 방 상세를 조회한다. `resume_target`이 `room`이면 방에서 대기하고 `call`이면 통화에 다시 연결한다. 마이크는 사용자가 직접 켠다. 이전 탭은 교체된 소켓과 통화를 정리하고 자동으로 소유권을 되찾지 않는다. 이전 탭의 동의 변경, 음성 복제 설정, 용어 등록·삭제 요청이 저장을 기다리는 동안 토큰이 교체되면 401 `ROOM_TOKEN_INVALID`를 반환하고 변경을 반영하지 않는다.

### PUT /rooms/{room_id}/participants/me/call

방 토큰으로 [목표 상태, 확인한 버전과 연결 SID](../../../contracts/room/call-state.request.json)를 보낸다. `target=call`은 본인 통화 연결을 확인하고 `target=room`은 통화만 종료하고 방에 남는다. [응답](../../../contracts/room/call-state.response.json)의 변경 번호가 오래됐으면 상세 조회로 갱신한다.

복귀 직후 새 통화 연결 보고가 실패하면 서버에 이전 연결 SID가 남을 수 있다. 이때 새 SID로 대기를 요청하면 서버는 LiveKit에서 본인의 연결이 사라졌는지 확인한다. 연결이 남아 있으면 409, 조회가 실패하면 503이다. 부재가 확인된 경우에만 최신 토큰과 변경 번호, 저장된 SID를 다시 검사하고 대기 상태로 바꾼다.

### 실패와 재접속

- 회원이 다른 기기에서 참여 중이면 현재 상태 조회와 복귀 모두 409 `IN_ROOM_ON_OTHER_DEVICE`다. 다시 조회해도 결과가 같으므로 그 기기에서 나온 뒤 입장하도록 안내한다.
- 그 밖에 기존 세션으로 복귀할 수 없으면 403, 무효한 방 토큰이면 401이다. 초대 없음은 404, 만료는 410이다.
- 409 `ROOM_SESSION_CHANGED`면 현재 참여와 연결 상태를 다시 확인한다. 사용자의 이전 이동 승인을 새 버전에 적용하지 않는다. 422는 잘못된 입력이다.
- 503 `ROOM_SESSION_UNAVAILABLE`은 연결 상태를 확인할 수 없는 경우다. 서버는 조회 장애를 퇴장으로 확정하지 않는다.
- 현재 토큰의 방 WebSocket과 LiveKit 통화가 모두 끊겼을 때만 기본 60초간 자리를 유지한다. 같은 단절 통지가 다시 와도 기한을 연장하지 않는다. 만료 후에도 두 연결과 참여 상태를 재검사하고 조회에 실패하면 퇴장을 보류한다. 단순 단절이나 탭 이동만으로는 `left_at`을 기록하거나 `participant.left`를 보내지 않는다. 사용자가 직접 방을 나가면 유예 없이 아래 절차를 따른다.

## 퇴장과 내보내기

### DELETE /rooms/{room_id}/participants/me

퇴장, 1:1 통화 종료. 인증: Participant

**성공**

- `204` 퇴장 완료. 응답 본문 없음

**참고**

- 방 전체에 WebSocket `participant.left`를 보낸다. 1:1 통화면 상대에게 `call.ended`(`reason: hung_up`)를 보낸다.
- 임시방에서 방장이 나가면 남은 회원 중 먼저 입장한 사람이 방장을 이어받는다. MVP에서는 회원이 없으면 먼저 입장한 게스트에게 넘긴다. 입장 시각이 같으면 참여자 ID 오름차순으로 정한다. `room.updated`의 `room.host_participant_id`로 알린다.
- 마지막 사람이 나가면 링크와 숫자 초대를 모두 만료시키고 임시방을 삭제한다. 통역 품질 지표와 기록 당시의 방 ID는 유지한다. 기존 초대 조회는 410, 회수한 방 토큰을 다시 쓰면 401이다. 통화만 끊는 동작은 이 API를 호출하지 않는다.

### DELETE /rooms/{room_id}/participants/{participant_id}

참여자 내보내기. 인증: Host

**성공**

- `204` 내보내기 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | 방 토큰이 없거나 무효함 |
| 403 | `FORBIDDEN` | 방장이 아니거나 자신의 참여자 ID를 지정함 |
| 404 | `NOT_FOUND` | 이 방에 없거나 이미 퇴장한 참여자 |

**참고**

- 대상의 `room_token`을 무효로 하고 LiveKit 연결을 끊는다. 방 전체와 대상에게 `participant.left`(`reason: removed`)를 보낸다.
- 회원을 내보내면 방이 끝날 때까지 같은 계정의 초대 조회와 입장 요청은 공개 목록·초대 링크·6자리 코드 어느 경로에서든 `403 ROOM_REENTRY_DENIED`로 거절한다. 기존 초대는 교체하지 않는다.
- 게스트 세션은 내보낸 계정과 연결되지 않는다. 로그아웃 후에도 기존 초대가 유효하고 빈자리가 있으면 링크나 6자리 코드로 게스트 입장이 가능하다. 방장의 내보내기 확인창에 이 한계를 안내한다.
- 게스트를 내보내면 초대 링크와 이미 발급된 6자리 코드를 함께 바꾼다. 숫자 코드가 없었다면 새로 발급하지 않는다. 방장은 `GET /rooms/{room_id}`로 새 초대를 확인한다. 다른 초대자도 이전 초대를 쓸 수 없으며 새 초대를 받은 게스트의 입장은 허용한다.

## 친구

### POST /friend-requests

닉네임은 회원 가입과 같은 규칙으로 앞뒤 공백을 제거한 뒤 1~20자로 검증한다. 닉네임과 초대 대상 ID에 널 문자가 있으면 422 `INVALID_REQUEST`를 반환한다.

친구 요청 보내기. 인증: User

**성공**

- `201` 새 대기 요청을 만든다. [요청 예시](../../../contracts/friend/send.request.json) · [응답 예시](../../../contracts/friend/send.response.json)
- `200` 같은 방향의 대기 요청이면 원래 `FriendRequest`를 돌려준다. 다시 알리지 않는다.
- `200` 상대가 먼저 보낸 요청이 있으면 이를 수락하고 [상대 User](../../../contracts/friend/accepted.response.json)를 돌려준다. 새 요청을 만들지 않는다. 클라이언트는 `request_id`와 `user_id`로 두 응답을 구별하고 목록을 다시 읽는다.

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

대기 중인 경우 다음과 같은 `FriendRequest`를 반환한다.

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
| 403 | `CANNOT_MESSAGE` | 자기 자신 또는 요청할 수 없는 상대. 차단 여부는 알리지 않음 |

**참고**

- 새 요청은 수신자에게 `friend.requested`, 자동 수락은 양쪽에 `friend.updated`(`added`)를 알린다. 이벤트는 커밋 후 전달한다. 개인 소켓 연결 전에는 알림이 오지 않으므로 목록 재조회로 최신 상태를 확인한다.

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

- 요청 본문은 없다. 커밋 후 `friend.updated`(`state: added`) 내부 이벤트를 발행한다. 개인 소켓 연동 전에는 양쪽에서 목록을 다시 조회한다.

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
| `items` | `User` 배열 | O | 친구. `status`는 지금 보이는 [활동 상태](README.md#user) | 현재 구현 |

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

- 커밋 후 `friend.updated`(`state: removed`) 내부 이벤트를 발행한다. 개인 소켓 연동 전에는 양쪽에서 목록을 다시 조회한다.

### POST /rooms/{room_id}/friend-invites

방에 참여 중인 회원이 친구를 현재 방으로 초대한다. 인증: Participant(User). 방 토큰으로 확인한 참여자에서 발신자를 얻는다.

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_id` | string | O | 초대할 친구의 사용자 ID | 명세 |
| `request_id` | string | O | 중복 방지용 UUID. 같은 초대 재시도에만 재사용 | 합의 |

```json
{
  "user_id": "u_2",
  "request_id": "00000000-0000-4000-8000-000000000041"
}
```

**성공**

- `204` 초대와 메시지를 함께 저장했거나 같은 발신자가 같은 참여·수신자에 대해 같은 요청을 재시도했다. 응답 본문 없음.

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 회원으로 참여 중이 아님 |
| 422 | `INVALID_REQUEST` | 요청 ID 누락·잘못된 입력 또는 기존 요청 ID를 다른 초대에 재사용 |
| 404 | `USER_NOT_FOUND` | 없는 사용자 |
| 403 | `CANNOT_MESSAGE` | 초대할 수 없는 상대. 차단 여부는 알리지 않음 |

**참고**

- 두 필드가 필수다. [재시도 키를 포함한 요청](../../../contracts/friend/invite.request.json)은 최초 전송 시 UUID를 한 번 만들고 응답이 끊기면 그대로 재사용한다. 다른 초대에는 새 UUID를 사용한다.
- PP-42의 실제 발급 경로를 유지한다. PP-50이 두 사람의 1:1 DM을 찾거나 만들고, 초대 발급과 메시지 저장 중 하나라도 실패하면 모두 취소한다.
- PP-42 발급과 PP-41의 `ROOM_INVITE` 메시지를 한 트랜잭션에서 저장하고 커밋 후 W12 `message.created`로 알리는 방식은 [#256 리뷰에서 합의](https://github.com/kf-jungle/pingpong/pull/256#pullrequestreview-6573724619)했다. 기존 `room.invited`와 중복 전송하지 않는다. 최신 상태 조회와 코드 교환은 [DM 초대 연동](../general/chat.md#room-invite)을 따른다.

## DM과 차단

2026-12-30부터 지호가 맡는다. 규칙을 정한 이유는 [DM과 차단 설계](../../features/dm/design.md)에 있다.

- 친구가 아닌 회원에게도 DM을 보낼 수 있다.
- 어느 한쪽이라도 차단하면 1:1 DM에서 둘 다 보낼 수 없다. 지난 대화는 둘 다 계속 읽는다. 해제하면 바로 다시 보낼 수 있다.
- 그룹 DM은 이미 만든 뒤에는 차단의 영향을 받지 않는다. 만들거나 추가할 때는 요청한 사람과 새로 들어올 사람 사이의 차단만 확인한다.
- 그룹의 이름과 참여자는 참여자 누구나 바꾼다. 새로 들어온 사람도 지난 대화를 모두 읽는다.
- 대화방을 만들어도 첫 글이 오기 전에는 만든 사람의 목록에만 보인다.
- 메시지와 통화는 저장·발신 직전에 [ChannelAccess](../../architecture/server-channels.md#access-rule)로 확인한다.

### POST /dms

1:1·그룹 DM 생성. 인증: User

**성공**

- `201` 새 DM 생성
- `200` 같은 상대와의 기존 1:1 DM 반환. 내가 숨겼던 대화면 내 목록에 다시 보인다. 상대의 숨김은 그대로다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_ids` | string 배열 | O | 나를 제외한 참여자의 사용자 ID. 1명이면 1:1, 2~9명이면 그룹 | 제안 |
| `name` | string 또는 null | X | 그룹 이름. 앞뒤 공백을 빼고 1~26자. 생략하면 이름 없는 그룹. 1:1에는 보낼 수 없음 | 제안 |

```json
{
  "user_ids": ["u_2"]
}
```

**응답**

`Dm` 객체를 반환한다. `members`는 요청한 본인이 맨 앞이다. [요청 예시](../../../contracts/dm/create.request.json) · [응답 예시](../../../contracts/dm/create.response.json) · [그룹 요청](../../../contracts/dm/group.create.request.json) · [그룹 응답](../../../contracts/dm/group.response.json)

```json
{
  "channel_id": "c_9",
  "type": "direct",
  "name": null,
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
| 422 | `INVALID_REQUEST` | 빈 목록, 본인 포함, 중복 ID, 나를 포함해 10명 초과, 1:1에 이름을 지정, 그룹 이름이 1~26자가 아님 |

**참고**

- 같은 두 사람이 동시에 요청해도 1:1 대화방은 하나다.
- 그룹은 같은 사람들로 다시 만들어도 새 대화방이다.

### GET /dms

최근 DM 목록. 인증: User

**성공**

- `200` 조회 성공

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `limit` | integer | X | 한 번에 받을 개수. 1~100개, 기본 20개 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Dm` 배열 | O | 마지막 글이 늦은 순. 글이 없으면 만든 시각으로 비교. 숨긴 뒤 새 글이 없는 DM은 제외 | 제안 |
| `next_before` | string 또는 null | O | 다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` | 제안 |

```json
{
  "items": [
    {
      "channel_id": "c_9",
      "type": "direct",
      "name": null,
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
        "channel_seq": "1",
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

[응답 예시](../../../contracts/dm/list.response.json)를 서버와 웹 시험이 함께 읽는다. 목록을 나누어 읽는 동안 새 글이 오면 순서가 바뀌어 같은 대화가 두 번 올 수 있다. 웹은 `channel_id`로 하나만 보여 준다.

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 1~100을 벗어난 `limit`, 내 대화방이 아닌 `before` |

### POST /dms/{channel_id}/hide

DM을 목록에서 숨기기. 인증: DM 참여자

**성공**

- `204` 숨김 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 참여자가 아니거나 없는 DM |

**참고**

- 요청 본문은 없다. 내 목록에서만 숨기고 대화 내용은 지우지 않는다.
- 새 글이 오거나 내가 같은 상대와 1:1 DM을 다시 열면 목록에 다시 보인다.

### GET /dms/{channel_id}

DM 한 건 조회. 인증: DM 참여자

**성공**

- `200` [`Dm`](README.md#dm) 객체. 목록에서 숨긴 대화도 준다

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 참여자가 아니거나 없는 DM |

### PATCH /dms/{channel_id}

그룹 이름 변경. 인증: DM 참여자

**성공**

- `200` 바뀐 [`Dm`](README.md#dm) 객체

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string 또는 null | O | 앞뒤 공백을 빼고 1~26자. `null`이면 이름을 지움 | 제안 |

[요청 예시](../../../contracts/dm/rename.request.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 참여자가 아니거나 없는 DM |
| 422 | `INVALID_REQUEST` | 1:1 DM, `name` 누락, 1~26자가 아님 |

### POST /dms/{channel_id}/members

그룹 참여자 추가. 인증: DM 참여자

**성공**

- `200` 바뀐 [`Dm`](README.md#dm) 객체. 이미 참여 중인 사람은 그대로 둔다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_ids` | string 배열 | O | 추가할 사용자 ID. 본인과 중복 없이 1~9명 | 제안 |

[요청 예시](../../../contracts/dm/add-members.request.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `USER_NOT_FOUND` | 없는 사용자가 있음 |
| 403 | `FORBIDDEN` | 참여자가 아니거나 없는 DM |
| 403 | `CANNOT_MESSAGE` | 추가하는 사람과 연락할 수 없는 상대가 있음. 차단 여부는 알리지 않음 |
| 422 | `INVALID_REQUEST` | 1:1 DM, 빈 목록, 본인 포함, 중복 ID, 추가한 뒤 10명 초과 |

**참고**

- 한 명이라도 거절되면 아무도 추가하지 않는다.
- 새로 들어온 사람은 지난 대화를 처음부터 읽는다. 나갔던 사람도 다시 추가할 수 있다.

### DELETE /dms/{channel_id}/members/me

그룹에서 나가기. 인증: DM 참여자

**성공**

- `204` 나가기 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 참여자가 아니거나 없는 DM. 이미 나간 뒤 다시 보낸 요청도 같음 |
| 422 | `INVALID_REQUEST` | 1:1 DM |

**참고**

- 나가면 지난 대화를 읽을 수 없다. 내가 쓴 글은 남은 사람에게 계속 보인다.
- 마지막 참여자가 나가면 대화방과 글을 지운다.

이름이나 참여자가 바뀌면 남은 참여자와 나간 사람에게 [`dm.updated`](../websocket.md#3-개인-이벤트-wsme)를 보낸다.

### GET /blocks

차단한 사용자 목록. 인증: User

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `User` 배열 | O | 내가 차단한 사용자. 나를 차단한 사람은 알리지 않는다. `status`는 넣지 않음. [응답 예시](../../../contracts/friend/blocks.response.json) | 제안 |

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
| 422 | `INVALID_REQUEST` | 자기 자신 |

**참고**

- 요청 본문은 없다. 이미 차단한 사용자여도 204를 반환한다.
- 친구였으면 친구 관계를 끊고 양쪽에 `friend.updated`(`removed`)를 알린다. 대기 중인 친구 요청은 방향과 관계없이 지운다. 친구가 아니었으면 아무것도 알리지 않는다.
- 차단 중에는 양쪽 모두 친구 요청, 1:1 DM 전송, 새 DM 만들기가 `CANNOT_MESSAGE`다. 이미 보낸 파티 초대도 친구 관계가 끊기면서 철회된다.

### DELETE /blocks/{user_id}

차단 해제. 인증: User

**성공**

- `204` 해제 완료. 응답 본문 없음

**참고**

- 차단하지 않은 사용자여도 204를 반환한다.
- 끊긴 친구 관계는 되살리지 않는다. 다시 친구 요청을 보낸다.
- 상대도 나를 차단했으면 상대가 해제할 때까지 연락할 수 없다.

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
