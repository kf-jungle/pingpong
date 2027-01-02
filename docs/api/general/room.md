# 입장과 복귀

[공통값](README.md) · [01 입장](#p01) · [02 복귀](#p02) · [03 동의](#p03) · [06 토큰](#p06) · [07 종료](#p07) · [11 초대](#p11) · [15 소켓](#p15)

<a id="p11"></a>

## 11 링크와 입력 코드

상철의 진입 화면 → 소희의 설정 화면 → 영민 R025 `GET /invites/{code}` → 200 [미리보기](#preview). 본문은 없습니다. 링크의 `/i/` 뒤 값과 여섯 자리 입력값을 구분합니다. 사용자가 확정하면 조회에 쓴 `code`를 그대로 R026 경로에 넣습니다. 마지막으로 선택한 초대의 응답만 표시합니다.

R025가 [`403 ROOM_REENTRY_DENIED`](../../../contracts/error.room_reentry_denied.json)를 반환하면 입장 양식을 열거나 R026을 요청하지 않고 바로 재입장 제한을 안내합니다. 미리보기 이후에도 방장이 내보낼 수 있으므로 R026에서 다시 검사하며 같은 오류에는 같은 안내를 표시합니다. 확인하거나 창을 닫으면 입장을 재요청하지 않고 홈으로 돌아갑니다. 공개 목록에서 시작했다면 게임과 언어 필터를 유지합니다. 다른 403 응답에는 내보내기 안내를 표시하지 않습니다.

<a id="invite"></a>

### 초대 화면 사이에서 넘기는 값

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `code` | string | 필수 | 영민 | 링크에서 가져온 초대 코드 또는 별도 입력 코드. `"012345"`를 숫자로 바꾸지 않음 |

<a id="preview"></a>

### R025 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `name` | string | 필수 | 영민 | 방 이름 |
| `game` | string | 필수 | 영민 | 게임 키 |
| `map` | string 또는 null | 필수 | 영민 | 맵 미선택 시 `null` |
| `participants` | integer | 필수 | 영민 | 현재 인원수. 자리 예약 없음 |
| `capacity` | integer | 필수 | 영민 | 정원 |
| `langs` | string[] | 필수 | 영민 | 방에서 사용하는 언어 코드 |

<a id="p01"></a>

## 01 방 생성과 초대 입장

소희의 웹 → 영민의 방 API. 게스트는 방을 만들기 전 `POST /guest-sessions`(본문 없음, 204), 초대로 들어갈 때는 유효한 R025로 세션을 확보합니다.

| 경로 | 웹이 보낼 최상위 필드 묶음 | 201 응답 |
|---|---|---|
| R022 `POST /rooms` | [공통 설정](#join) + [최초 입장](#first) + [방 생성](#create) | [참여 결과](#joined) + [초대 링크](#created) |
| R026 `POST /invites/{code}/join` | [공통 설정](#join) + [최초 입장](#first) | [참여 결과](#joined) |
| R057, R111, R112 | [공통 설정](#join)만 사용 | [참여 결과](#joined) |

`+`는 한 JSON 객체에 필드를 합친다는 뜻입니다. R022·R026은 공통 설정에서 `voice_sample_id`를 뺍니다. 현재 서버는 동의한 샘플 ID를 최초 입장에 넣으면 422 `VOICE_SAMPLE_INVALID`로 거절합니다. [생성 요청](../../../contracts/room/create-retry.request.json) · [초대 입장 요청](../../../contracts/room/invite-join-retry.request.json)

<a id="join"></a>

### 공통 설정

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `speak_lang` | string | 필수 | 소희 웹 | 사용자가 선택한 발화 언어 |
| `listen_lang` | string | 필수 | 소희 웹 | 사용자가 선택한 수신 언어 |
| `consents` | [consents](#consents) | 필수 | 소희 웹 | 세 키 모두 전송. 개별 동의는 사용자가 선택 |
| `voice_sample_id` | string | 선택 | 소희 | R022·R026은 지금 생략하고 [입장 후 연결](commands.md#p16). R057·R111·R112 초안에만 선택 전달 |

<a id="first"></a>

### 최초 입장에 추가

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `nickname` | string | 필수 | 사용자 | 방에서 쓸 이름. ID로 사용하지 않음 |
| `request_id` | string 또는 null | 선택 | 소희 웹 | UUID v4. 생략·`null`이면 요청 복구 불가. 같은 요청 재시도 시 유지 |
| `notice_version` | string | 필수 | 영민 | 안내 버전 `room-entry-v5`를 웹에서 확인 후 전달 |
| `terms_accepted` | boolean | 필수 | 사용자 | `true`만 입장. 거절은 422 `CONSENT_REQUIRED` |

<a id="create"></a>

### 방 생성에만 추가

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `name` | string | 필수 | 사용자 | 방 이름 |
| `game` | string | 필수 | 사용자 | 게임 키를 선택 |
| `map` | string 또는 null | 선택 | 사용자 | 미선택이면 생략 가능 |
| `capacity` | integer | 필수 | 사용자 | 방 정원 |
| `visibility` | string | 필수 | 사용자 | `private` 또는 `public` |

<a id="p03"></a>

## 03 입장 동의와 철회

소희의 웹 → R029 `PUT /rooms/{room_id}/participants/me/consents` → 영민의 방 상태. 요청 본문은 아래 세 필드 자체입니다. 200 응답도 같은 모양입니다. 최초 입장에서는 이 객체를 `consents`에 넣습니다.

<a id="consents"></a>

### Consents

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `ai_processing` | boolean | 필수 | 사용자 | 통역 처리. `true` 필수 |
| `voice_sample` | boolean | 필수 | 사용자 | 샘플 동의. `false`면 서버가 `voice_clone_on=false`, `voice_sample_id=null`로 갱신 |
| `transcript` | boolean | 필수 | 사용자 | 기록 동의. `false`도 유효 |

모두 `boolean`입니다. 선택 동의를 거절한 경우에도 키를 빼지 않습니다. [목소리만 끄기](commands.md#p16)는 동의 철회와 구분합니다.

<a id="p06"></a>

## 06 방 참여 결과와 토큰

영민이 참여자를 저장하고 지호에게 `roomId`와 `participantId`를 문자열로 넘깁니다. 지호의 [토큰](../../../contracts/room/tokens.json)을 합쳐 [입장 응답](../../../contracts/room.entry.response.json)을 만듭니다. 토큰은 입장한 본인에게만 보냅니다.

<a id="joined"></a>

### R022·R026·R057·R111·R112·R137의 공통 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 영민 | 방 API·방 소켓·LiveKit 방 이름 |
| `participant_id` | string | 필수 | 영민 | 방 안의 한 사람. 사람의 LiveKit `identity`와 동일 |
| `room_token` | string | 필수 | 지호 | 방 API Bearer 인증 및 [소켓 인증](#p15)에만 사용 |
| `livekit_token` | string | 필수 | 지호 | 미디어 연결 전용 |

<a id="created"></a>

### R022 응답에만 추가

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `invite_url` | string | 필수 | 영민 | 초대 링크. 여섯 자리 입력 코드와 별개 |

<a id="joined-event"></a>

### W01 participant.joined의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant` | [participant](#participant) | 필수 | 영민 | 새 참여자의 공개 정보만 소희가 방으로 전달 |
| `count` | integer | 필수 | 영민 | 참여 확정 후 인원수. 복귀·같은 요청 복구에는 W01을 다시 보내지 않음 |

<a id="participant"></a>

### W01과 R024의 참여자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant_id` | string | 필수 | 영민 | 입장 결과와 같은 ID |
| `number` | integer | 필수 | 영민 | 방에서 부르는 번호 |
| `nickname` | string | 필수 | 영민 | 해당 방에서 사용할 이름 |
| `speak_lang` | string | 필수 | 영민 | 입장 때 저장한 발화 언어 |

<a id="p02"></a>

## 02 복귀

소희의 웹 → 영민의 방 API. R136과 R137은 기존 세션 쿠키, R024는 새 방 토큰을 사용합니다. R136에서 본 `participant_id`와 `session_version`을 한 쌍으로 보관합니다. 409 `ROOM_SESSION_CHANGED`면 재조회하고 이전 이동 승인을 폐기합니다. 409 `IN_ROOM_ON_OTHER_DEVICE`면 재조회하지 않고 다른 기기에서 참여 중이라고 안내합니다.

| 경로 | 입력 | 200 응답 |
|---|---|---|
| R136 `GET /room-sessions/current` | 본문 없음 | [현재 참여](#current) · [예시](../../../contracts/room/current.response.json) |
| R137 `POST /room-sessions/resume` | [복귀 요청](#resume) · [예시](../../../contracts/room/resume.request.json) | [참여 결과](#joined) + [복귀 정보](#resumed) · [예시](../../../contracts/room/resume.response.json) |
| R024 `GET /rooms/{room_id}` | 본문 없음 | [방 상세](#detail) · [예시](../../../contracts/room/detail.response.json) |

<a id="current"></a>

### R136 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `state` | string | 필수 | 영민 | `no_session`·`none`이면 이 키만 반환. `ready`·`reconnecting`은 자동 복귀, `confirm_transfer`는 이동 확인, `pending`은 재조회 |
| `room_id` | string | 조건 | 영민 | 현재 참여가 있으면 필수 |
| `participant_id` | string | 조건 | 영민 | 현재 참여가 있으면 필수. R137의 `expected_participant_id`로 전달 |
| `session_version` | integer | 조건 | 영민 | 현재 참여가 있으면 필수. R137의 `expected_session_version`으로 전달 |
| `reconnect_deadline_at` | string 또는 null | 조건 | 영민 | 현재 참여가 있으면 필수. UTC 유예 기한 또는 `null` |

<a id="resume"></a>

### R137 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `expected_participant_id` | string | 필수 | 영민 | 웹이 R136의 ID를 그대로 보냄 |
| `expected_session_version` | integer | 필수 | 영민 | 웹이 R136에서 본 변경 번호를 보냄 |
| `confirm_transfer` | boolean | 필수 | 사용자 | 자동 복귀는 `false`, 사용자가 이동에 동의한 뒤에만 `true` |
| `code` | string | 조건 | 영민 | 초대에서 복귀할 때만 필수. 그 외 생략 |

<a id="resumed"></a>

### R137 응답에 추가

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `resume_target` | string | 필수 | 영민 | `room`이면 방 대기, `call`이면 통화 재연결 |
| `session_version` | integer | 필수 | 영민 | 새 변경 번호. 다음 R138에 사용 |

<a id="detail"></a>

### R024 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room` | [room](#room) | 필수 | 영민 | 공용 방 정보 |
| `my_participant_id` | string | 필수 | 영민 | 내 참여자 ID |
| `invite` | [invite-detail](#invite-detail) | 조건 | 영민 | 코드 열람 권한이 있을 때만 포함 |
| `participants` | [participant](#participant)[] | 필수 | 영민 | 현재 참여자 목록. R025의 인원수와 다름 |
| `my_session_version` | integer | 필수 | 영민 | 내 최신 변경 번호 |
| `my_consents` | [consents](#consents) | 필수 | 영민 | 저장한 세 동의 값 |
| `my_settings` | [settings](commands.md#settings) | 필수 | 지호 | 내 통화·통역 설정 |
| `interpretation_status` | [interpretation](commands.md#interpretation) | 필수 | 지호 | 통역 장애·복구 상태 |
| `voice_clone_status` | [clone](commands.md#clone) 또는 null | 필수 | 소희 | 복제 상태가 없으면 `null` |

<a id="room"></a>

### R024 room

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `name` | string | 필수 | 영민 | 방 이름 |
| `game` | string | 필수 | 영민 | 게임 키 |
| `map` | string 또는 null | 필수 | 영민 | 미선택이면 `null` |
| `capacity` | integer | 필수 | 영민 | 방 정원 |
| `visibility` | string | 필수 | 영민 | `public` 또는 `private` |
| `permissions` | [permissions](#permissions) | 필수 | 영민 | 방별 허용 범위 |
| `host_participant_id` | string | 필수 | 영민 | 현재 방장의 참여자 ID |

<a id="permissions"></a>

### 방 권한

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_code_view` | string | 필수 | 영민 | 입력 코드 조회 범위. `host` 또는 `all` |
| `glossary_edit` | string | 필수 | 영민 | 기존 용어 수정 범위. `host` 또는 `all` |

<a id="invite-detail"></a>

### R024 invite

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `invite_url` | string | 필수 | 영민 | 현재 초대 링크 |
| `room_code` | string 또는 null | 필수 | 영민 | 발급한 여섯 자리 문자열. 발급 전이면 `null` |

<a id="p07"></a>

## 07 통화만 끊기와 퇴장

지호가 R030 `POST /webhooks/livekit`의 `Authorization` 서명과 `application/webhook+json` 원본 본문을 확인합니다. [사람의 종료 예시](../p0/auth-profile-call.md#post-webhookslivekit)에서 필요한 값만 아래에 적었습니다. 영민에게 `RoomParticipant(room.name, participant.identity)`를 넘기고 204로 답합니다. 워커 종료는 넘기지 않습니다.

<a id="webhook"></a>

### R030 연결 종료 판정에 쓰는 값

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `event` | string | 필수 | LiveKit | `participant_left`일 때만 사람의 종료를 확인 |
| `room` | [live-room](#live-room) | 조건 | LiveKit | 방 관련 이벤트에서 사용 |
| `participant` | [live-participant](#live-participant) | 조건 | LiveKit | 참여자 이벤트에서 사용 |

<a id="live-room"></a>

### LiveKit 방

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `name` | string | 필수 | 영민 | LiveKit에 넘긴 `room_id` |

<a id="live-participant"></a>

### LiveKit 참여자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `identity` | string | 필수 | 영민 | 사람은 `participant_id` 사용 |
| `kind` | string | 선택 | LiveKit | 일반 참여자는 생략 가능. `AGENT`는 제외 |

사용자 기기 → 영민 R138 `PUT /rooms/{room_id}/participants/me/call` → 200 [연결 결과](#call-result). 503이면 상태를 유지합니다. 명시적 퇴장만 R028 `DELETE /rooms/{room_id}/participants/me`(본문 없음, 204)를 호출합니다. [연결 요청](../../../contracts/room/call-state.request.json) · [결과](../../../contracts/room/call-state.response.json)

<a id="call"></a>

### R138 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `target` | string | 필수 | 웹 | `call`은 통화 연결, `room`은 통화만 종료하고 방에 남음 |
| `expected_session_version` | integer | 필수 | 영민 | R137·R138의 `session_version` 또는 R024의 `my_session_version` 중 최신 값 |
| `participant_sid` | string | 필수 | LiveKit | 이번 통화의 SID. 참여자 ID와 구분 |

<a id="call-result"></a>

### R138 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `target` | string | 필수 | 영민 | 확인된 `call` 또는 `room` |
| `session_version` | integer | 필수 | 영민 | 최신 변경 번호. 이전 응답으로 덮어쓰지 않음 |

<a id="p15"></a>

## 15 방 소켓 인증

소희의 웹 → `/ws/rooms/{room_id}` → 소희의 핸들러가 지호의 토큰 조회 결과와 방·참여를 확인합니다. [첫 프레임](../../../contracts/websocket/auth.request.json)으로 `auth`를 보낸 뒤 [auth.ok](../../../contracts/websocket/auth.ok.json)가 와야 구독을 시작합니다. `auth.error`의 `data`는 [공통 오류](README.md#error)와 같습니다. 무효 토큰은 재입장, 다른 방은 `FORBIDDEN`으로 종료합니다.

<a id="auth"></a>

### auth의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_token` | string | 필수 | 지호 | 최초 입장 또는 복귀 응답의 최신 값 |

<a id="authenticated"></a>

### auth.ok의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 영민 | 소켓 경로와 같은 방 |
| `participant_id` | string | 필수 | 영민 | 인증한 참여자 |
