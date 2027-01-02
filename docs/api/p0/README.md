# P0 요청·응답 초안 (팀 검토 전)

> 팀 노션 문서(2026-12-24 16:57 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

- [지호: 로그인·내 정보·통화 (20개)](auth-profile-call.md)
- [영민: 방·초대·친구·DM·파일 (33개)](room-friend-dm-file.md)
- [소희: 동의·목소리 샘플·메시지 (12개)](consent-voice-message.md)
- [상철: 용어집·서버·채널·번역 (19개)](glossary-server-translation.md)

| 항목 | 내용 |
|---|---|
| 상태 | 팀 검토 전 초안 |
| 작성일 | 2026-12-24 |
| 작성 기준 | [REST API 명세서](../rest.md) v0.10(2026-12-24), 노션 역할 분담의 담당 API |
| 범위 | P0 API 84개. 지호 20, 영민 33, 소희 12, 상철 19 |

REST API 명세서는 함께 쓰는 형식만 정하고, 나머지 요청·응답 필드는 담당자가 구현하면서 확정하도록 남겨 두었다. 그래서 필드 타입이 없고 P0 중 54개는 응답 형식도 없다. 이 문서는 그 부분을 채운 제안이다. 담당자가 맡은 페이지를 확인하고, 아래 "팀 확인이 필요한 항목"을 결정하면 확정할 수 있다.

**구분 열 읽는 법**

- **명세**: 이 문서를 작성할 당시 REST API 명세서에 같은 뜻의 영문 이름이 있던 필드
- **명세(검토 중)**: 명세서에 "제안"으로 적혀 있는 필드
- **제안**: 이 문서에서 새로 추가한 필드
- **현재 구현**은 해당 경로의 코드로 확인한 입력 검사와 응답 형식이다.

명세서에는 200, 201, 202, 204를 쓰는 규칙과 오류 코드 목록이 있지만 API별로 지정돼 있지는 않다. 그래서 필드 타입, 필수 여부, API별 성공·실패 코드, 명세서 13장에 없는 API의 응답 형식은 모두 제안이다. `<...>`로 쓴 값은 실제 값을 넣지 않은 자리 표시다.

## 1. 공통 규칙

### 1.1 성공 확인

성공 여부는 응답 본문의 `success` 같은 필드가 아니라 HTTP 상태 코드로 판단한다. 2xx면 성공, 4xx와 5xx면 실패다.

| 코드 | 사용하는 경우 | 응답 본문 |
|---|---|---|
| 200 | 조회, 수정, 기존 데이터 반환 | 있음 |
| 201 | 새 데이터 생성, 방·채널 입장 | 있음 |
| 202 | 접수만 하고 나중에 처리(인증번호 발송) | 있음 |
| 204 | 삭제, 숨김, 로그아웃처럼 돌려줄 데이터가 없는 성공 | 없음 |
| 302 | Google 로그인 화면 이동, 로그인 결과에 따른 웹 화면 이동 | 없음 |

204는 본문을 가질 수 없는 상태 코드다([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#name-204-no-content)). 응답 본문이 비어 있어도 상태 코드가 204면 정상 처리된 것이다.

### 1.2 실패 응답

모든 실패는 같은 형식을 쓴다. 화면은 `message`가 아니라 `code`로 분기한다.

```json
{
  "code": "ROOM_FULL",
  "message": "방 정원이 찼습니다."
}
```

아래 오류는 여러 API에서 공통으로 발생할 수 있어, API별 실패 표에는 특별히 처리해야 할 때만 적었다.

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인 세션이 없거나 만료됨 |
| 401 | `ROOM_TOKEN_INVALID` | 방 안 API의 `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐) |
| 403 | `FORBIDDEN` | 권한이 없거나 다른 방의 `room_token`을 사용함 |
| 404 | `NOT_FOUND` | 대상이 없음 |
| 422 | `INVALID_REQUEST` | 필수 필드 누락, 형식 오류 |
| 429 | `TOO_MANY_REQUESTS` | 요청 횟수 초과 |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |

### 1.3 형식

필수·항상 포함 열의 `O`는 키 필수, `X`는 생략 가능이다. `null`은 타입에 명시한 경우에만 쓴다. 예시의 값을 기본값으로 쓰지 않는다. [연결별 필드 기준](../../agreements/fields.md)에서 송수신 담당자와 해당 규격을 함께 확인한다.

- 기본 주소는 `/api/v1`이고, 요청과 응답은 UTF-8 JSON이다. 필드 이름은 `snake_case`를 쓴다.
- 시각은 UTC ISO 8601 문자열이다. 예: `2026-12-30T12:00:00Z`
- 언어 코드는 `ko`, `en`, `ja`, `zh`다.
- PATCH는 바꿀 필드만, PUT은 전체 값을 보낸다.
- 로그인 사용자는 세션 쿠키(`SESSION`)로 인증한다. 방 참여자는 `Authorization: Bearer <room_token>`으로 인증한다.

### 1.4 목록

목록은 배열을 그대로 반환하지 않고 `items`에 담는다. 나누어 조회하는 목록에는 `next_before`를 추가한다. 다음 조회에서 이 값을 `before`로 보내고, `null`이면 마지막 페이지다. 두 이름은 모두 제안이다.

## 2. 팀 확인이 필요한 항목

명세서에 없거나, 미정으로 남아 있거나, 문서끼리 다른 내용이다. 초안은 제안대로 작성했으며, 결정이 바뀌면 해당 API를 고쳐야 한다.

| 번호 | 항목 | 현재 상태 | 제안 | 담당 |
|---|---|---|---|---|
| 1 | 로그인·게스트 인증 방식 | 지호가 Redis 세션과 HttpOnly 쿠키로 정했다([PP-33](../../features/login/design.md)). 입장 전 게스트의 녹음도 이 세션으로 구분 | 없음 | 지호 |
| 2 | 게스트의 방 생성 | 명세서는 로그인 사용자만 허용하고, 역할 분담 문서는 12/30에만 게스트도 허용한다 | 명세서에 12/30 임시 예외로 표시 | 영민 |
| 3 | 방장과 내 참여자 ID | `GET /rooms/{room_id}` 응답에 방장이 누구인지, 내가 누구인지 알 수 있는 값이 없다 | `room.host_participant_id`, `my_participant_id` 추가 | 영민 |
| 4 | 방장이 먼저 나갔을 때 | [임시방은 회원 우선, 같은 유형이면 입장순으로 승계](room-friend-dm-file.md#delete-roomsroom_idparticipantsme) | 상시 서버의 소유권 이전은 별도 결정 | 영민 |
| 5 | 목록 응답 형식 | 목록을 감싸는 형식과 다음 페이지 표시가 없다 | `items`, `next_before` 사용 | 전원 |
| 6 | 서버 내부 오류 코드 | 오류 코드 표에 500이 없다 | 500 `INTERNAL_ERROR` 추가 | 지호 |
| 7 | `participants`의 뜻 | 공개 목록과 WebSocket `voice.updated`에서는 인원수(숫자)이고, 방 조회에서는 참여자 배열이다 | 인원수는 `participant_count`로 이름 변경. 초안의 예시는 명세서의 현재 이름을 유지 | 영민, 상철, 소희 |
| 8 | 업로드 확인 실패 응답 | 업로드하지 않은 녹음이나 파일을 사용했을 때의 응답이 미정이다. `VOICE_SAMPLE_INVALID`는 "너무 짧거나 시끄러운 녹음"으로만 정의돼 있다 | 입장은 `VOICE_SAMPLE_INVALID`, 메시지 전송은 `INVALID_REQUEST` 사용 | 소희, 영민 |
| 9 | LiveKit 서버 주소 | 입장 응답에 토큰만 있고 접속 주소가 없다 | 응답에 넣지 않고 프런트엔드 환경변수로 관리 | 지호 |
| 10 | 통화 중 동의 철회 | 필수 동의를 철회하면 요청을 거부할지, 통역을 중지할지 정해지지 않았다 | 초안은 `CONSENT_REQUIRED`로 거부 | 소희 |
| 11 | 메시지의 `lang` | 응답에는 있지만 누가 정하는지 적혀 있지 않다 | 서버가 본문을 보고 판별 | 소희, 상철 |
| 12 | 기존 용어의 뜻 | 명세서는 기존 뜻과 새 뜻을 함께 표시하라고 하지만, 미리 보기 응답에는 기존 번역만 있다 | `old_meaning` 추가 | 상철 |
| 13 | 검사 전 파일 | 검사 중이거나 차단된 파일을 나타낼 방법이 없다 | `status`에 `pending`, `ready`, `rejected` 사용 | 영민 |
| 14 | 활동 상태 값 | PP-52에서 `online`(온라인), `away`(자리 비움), `in_game`(게임 중), `offline`(오프라인)으로 정했고 PP-109에서 `dnd`(방해 금지)를 더했다 | 없음 | 지호 |
| 15 | 제한 값 | 닉네임은 앞뒤 공백을 뺀 1~20자다. [비밀번호 규칙과 로그인·인증번호의 제한 값](auth-profile-call.md#비밀번호-규칙)은 PP-34에서 정했다. 정원, 파일 형식과 크기, 목록 개수, 그 밖의 요청 횟수, S3 주소의 만료 시간이 없다 | 담당 API별로 값 결정 | 전원 |
| 16 | 같은 이메일의 계정 | Google 계정과 이메일 계정을 자동으로 연결하지 않는다. Google 회원이 설정에서 비밀번호를 정하면 한 계정을 두 방법으로 쓴다 | 이메일로 가입한 회원이 Google을 연결하는 기능은 없다. 요청이 있으면 검토 | 지호 |
| 17 | 연락을 받을 수 없는 사용자 | 친구 초대와 통화 발신은 WebSocket으로만 알린다. 접속하지 않은 사용자, 무응답 종료 시간, 통화 중 수신 처리가 정해지지 않았다 | P0에서는 접속 중인 친구에게만 초대·발신 허용 | 영민, 지호 |
| 18 | 숨긴 DM의 재표시 | [DM 허용 범위와 차단의 영향](room-friend-dm-file.md#dm과-차단)은 PP-50에서 정했다. 숨긴 DM이 새 메시지를 받았을 때의 표시는 메시지 저장(PP-41)을 기다린다 | 숨긴 시각보다 새로운 메시지가 오면 다시 표시 | 지호 |
| 19 | 서버 초대 만료 기한 | 만들 때 1일, 7일, 만료 없음 중에서 고르기로 [PP-59](../../architecture/server-channels.md#pp-59)에서 정했다. 사용 횟수 제한은 없다 | 횟수 제한이 필요하다는 요청이 있으면 검토 | 상철 |

## 3. 공통 객체

여러 API가 함께 쓰는 형식이다. 담당자별 페이지의 표에 적힌 객체 이름(`User`, `Message` 등)은 이 장의 형식을 뜻한다.

### EntryRequest

입장 요청. 방 생성, 초대 입장, 음성 채널 입장, 1:1 통화 발신·수락이 함께 쓴다.

`voice_sample`은 반드시 보내되 동의 여부는 선택한다. `false`이면 서버는 `voice_sample_id`를 무시하고 기본 음성으로 입장시킨다. [공통 입장 규칙](../rest.md#입장)을 따른다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `consents` | `Consents` | O | 동의 항목 | 명세 |
| `voice_sample_id` | string | X | 등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용 | 명세 |

```json
{
  "speak_lang": "ko",
  "listen_lang": "ko",
  "consents": {
    "ai_processing": true,
    "voice_sample": false,
    "transcript": false
  }
}
```

### EntryResponse

입장 응답. 토큰은 로그에 남기지 않는다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `room_id` | string | O | 방 ID. 이후 `/rooms/{room_id}` API에 사용 | 명세 |
| `participant_id` | string | O | 이 방에서 쓰는 내 참여자 ID | 명세 |
| `room_token` | string | O | 방 안 API 인증 토큰. `Authorization: Bearer`로 전송 | 명세 |
| `livekit_token` | string | O | LiveKit 연결 토큰 | 명세 |

```json
{
  "room_id": "r_7",
  "participant_id": "p_1",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>"
}
```

### Consents

동의 항목.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `voice_sample` | boolean | O | 목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장 | 명세 |
| `transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |

```json
{
  "ai_processing": true,
  "voice_sample": true,
  "transcript": true
}
```

### User

사용자.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `user_id` | string | O | 사용자 ID | 명세 |
| `nickname` | string | O | 닉네임 | 명세 |
| `tag` | string | O | 식별번호 4자리. 앞자리 0을 유지하는 문자열 | 명세 |
| `avatar_url` | string 또는 null | O | 프로필 사진 주소. 없으면 `null` | 명세 |
| `status` | string | X | 지금 보이는 활동 상태. `online`(온라인), `away`(자리 비움), `in_game`(게임 중), `dnd`(방해 금지), `offline`(오프라인). 친구 목록과 `GET /servers/{server_id}/members`에만 포함. 접속하지 않았으면 `offline` | 현재 구현 |
| `has_password` | boolean | X | 비밀번호 설정 여부. 내 정보에만 포함 | 명세 |

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "status": "online"
}
```

### MyProfile

내 정보. `User`의 `user_id`, `nickname`, `tag`, `avatar_url`, `has_password`에 아래 필드를 더한다. 이메일과 동의가 들어 있으므로 본인에게만 보낸다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string 또는 null | O | 가입한 이메일. 소문자 | 현재 구현 |
| `speak_lang` | string 또는 null | O | 마지막으로 고른 발화 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `listen_lang` | string 또는 null | O | 마지막으로 고른 수신 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `ai_processing` | boolean 또는 null | O | 계정의 AI 음성 처리 동의. 계정에서 받은 적이 없거나 예전 안내에 동의했으면 `null` | 현재 구현 |
| `status` | string | O | 내가 고른 활동 상태. 처음 값은 `online`. 다른 사람에게는 접속해 있을 때만 이 값으로 보인다 | 현재 구현 |
| `bio` | string 또는 null | O | 기본 자기소개. 정하지 않았으면 `null` | 현재 구현 |
| `status_message` | string 또는 null | O | 상태 메시지. 모든 서버에서 같다. 정하지 않았으면 `null` | 현재 구현 |

`avatar_url`은 지금 항상 `null`이고, Google 가입자의 `has_password`는 `false`다. [공용 예시](../../../contracts/account/me.response.json)

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "has_password": false,
  "email": "user@example.com",
  "speak_lang": "ko",
  "listen_lang": "en",
  "ai_processing": true,
  "status": "online",
  "bio": null,
  "status_message": null
}
```

### Room

방.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 방 이름 | 명세 |
| `game` | string | O | 게임 키. 새 서버 음성방은 `voice`. 모집 게임은 `voice_channel.recruitment_game`으로 구분 | 현재 구현 |
| `map` | string 또는 null | O | 맵 키. 선택하지 않으면 `null` | 명세 |
| `capacity` | integer 또는 null | O | 임시방은 정원 2~10명. 서버 음성방은 정원 제한 없이 `null` | 현재 구현 |
| `visibility` | string | O | 공개 범위. `public`, `private` | 명세 |
| `permissions` | object | O | 기능별 허용 범위. 값은 `host`, `all` | 명세 |
| `permissions.room_code_view` | string | O | 6자리 코드를 볼 수 있는 범위 | 명세 |
| `permissions.glossary_edit` | string | O | 기존 용어를 수정할 수 있는 범위 | 명세 |
| `host_participant_id` | string | O | 현재 방장의 참여자 ID. 승계 시 `room.updated`로 알린다 | 명세 |

```json
{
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
}
```

### RoomSummary

방 요약. 공개 파티 목록과 초대 정보 조회가 함께 쓴다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 방 이름 | 명세 |
| `game` | string | O | 게임 키 | 명세 |
| `map` | string 또는 null | O | 맵 키. 선택하지 않으면 `null` | 명세 |
| `participants` | integer | O | 현재 인원수 | 명세 |
| `capacity` | integer | O | 정원 | 명세 |
| `langs` | string 배열 | O | 참여자들이 쓰는 언어 | 명세 |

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

### Settings

내 통역 설정.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `speak_lang` | string | O | 발화 언어 | 명세 |
| `listen_lang` | string | O | 수신 언어 | 명세 |
| `interpretation_on` | boolean | O | 통역 사용 여부 | 명세 |
| `voice_clone_on` | boolean | O | 목소리 복제 사용 여부 | 명세 |

```json
{
  "speak_lang": "ko",
  "listen_lang": "ko",
  "interpretation_on": true,
  "voice_clone_on": true
}
```

### Term

용어. `source_lang`이 같고 띄어쓰기와 대소문자를 무시한 `source_text`가 같으면 같은 용어로 본다. 응답의 `source_text`는 먼저 등록된 표현이라 보낸 글자와 다를 수 있으니, 목록에서는 `term_id`로 찾는다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `term_id` | string | O | 용어 ID | 명세 |
| `source_text` | string | O | 원래 표현 | 명세 |
| `source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `meaning` | string 또는 null | O | 모국어로 쓴 뜻. 입력하지 않았으면 `null` | 명세 |
| `translations` | object(언어 코드별 string) | O | 언어 코드별 번역 표현 | 명세 |
| `created_by` | string | O | 등록한 참여자 ID | 명세 |

```json
{
  "term_id": "t_1",
  "source_text": "개피",
  "source_lang": "ko",
  "meaning": "체력이 거의 없음",
  "translations": {
    "en": "one shot",
    "zh": "残血"
  },
  "created_by": "p_1"
}
```

### Message

메시지.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `message_id` | string | O | 메시지 ID | 명세 |
| `channel_seq` | string | O | 채널별 순번 | PP-41 |
| `message_type` | string | X | 초대는 `ROOM_INVITE`, [새 멤버 환영 글](../general/chat.md#member-joined)은 `MEMBER_JOINED`, 일반 글은 생략 | PP-41 |
| `room_invite` | object | X | [초대 ID, 방 ID, 방 이름과 발급 상태](../general/chat.md#room-invite). 초대에만 포함 | PP-41 |
| `channel_id` | string | O | 채널 또는 DM ID | 명세 |
| `author` | object | O | 작성자 | 명세 |
| `author.user_id` | string | O | 작성자의 사용자 ID | 명세 |
| `author.nickname` | string | O | 작성자의 닉네임 | 명세 |
| `text` | string | O | 본문. 멘션은 `<@user_id>` 형식 | 명세 |
| `lang` | string | O | 본문 언어 | 명세 |
| `reply_to_id` | string 또는 null | O | 답장 대상 메시지 ID | 명세 |
| `thread_root_id` | string 또는 null | O | 스레드 첫 메시지 ID | 명세 |
| `files` | `File` 배열 | O | 첨부 파일. 없으면 빈 배열 | 명세 |
| `reactions` | object 배열 | O | 이모지 반응. 없으면 빈 배열 | 명세 |
| `reactions[].emoji` | string | O | 이모지 | 명세 |
| `reactions[].count` | integer | O | 반응한 사람 수 | 명세 |
| `reactions[].mine` | boolean | O | 내가 반응했는지 여부 | 명세 |
| `pinned` | boolean | O | 상단 고정 여부 | 명세 |
| `edited_at` | string(UTC 시각) 또는 null | O | 마지막 수정 시각. 수정한 적이 없으면 `null` | 명세 |
| `created_at` | string(UTC 시각) | O | 작성 시각 | 명세 |

```json
{
  "message_id": "m_1",
  "channel_seq": "12",
  "channel_id": "c_1",
  "author": {
    "user_id": "u_1",
    "nickname": "민수"
  },
  "text": "9시에 모여요 <@u_2>",
  "lang": "ko",
  "reply_to_id": null,
  "thread_root_id": null,
  "files": [],
  "reactions": [
    {
      "emoji": "👍",
      "count": 2,
      "mine": true
    }
  ],
  "pinned": false,
  "edited_at": null,
  "created_at": "2026-12-30T12:00:00Z"
}
```

### File

파일. 명세서에는 등록 요청의 필드만 있다. 메시지의 `files` 항목 형식은 이 객체로 제안한다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `file_id` | string | O | 파일 ID | 명세(검토 중) |
| `file_name` | string | O | 원래 파일 이름 | 명세(검토 중) |
| `content_type` | string | O | MIME 형식 | 명세(검토 중) |
| `size_bytes` | integer | O | 파일 크기(바이트) | 명세(검토 중) |
| `status` | string | O | 검사 상태. `pending`(검사 전), `ready`(다운로드 가능), `rejected`(차단) | 제안 |

```json
{
  "file_id": "f_1",
  "file_name": "route.png",
  "content_type": "image/png",
  "size_bytes": 182044,
  "status": "ready"
}
```

### FriendRequest

친구 요청. `request_id`, `from_user`는 WebSocket `friend.requested` 이벤트에 있는 이름이다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `request_id` | string | O | 친구 요청 ID | 명세 |
| `from_user` | `User` | O | 보낸 사용자 | 명세 |
| `to_user` | `User` | O | 받는 사용자 | 제안 |
| `created_at` | string(UTC 시각) | O | 요청 시각 | 제안 |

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

### Dm

DM.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `channel_id` | string | O | DM ID. 메시지 API의 `channel_id`로 사용 | 명세 |
| `type` | string | O | `direct`(1:1), `group`(그룹) | 제안 |
| `name` | string 또는 null | O | 그룹 이름. 1:1이거나 정하지 않았으면 `null` | 제안 |
| `members` | `User` 배열 | O | 나를 포함한 참여자. 내가 맨 앞 | 제안 |
| `last_message` | `Message` 또는 null | O | 마지막 메시지. 없으면 `null` | 제안 |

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

### Server

서버.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `server_id` | string | O | 서버 ID | 명세 |
| `name` | string | O | 서버 이름 | 제안 |
| `owner_user_id` | string | O | 서버 소유자의 사용자 ID | 제안 |
| `game` | string 또는 null | O | 대표 게임 키. 고르지 않았으면 null | 현재 구현 |
| `visibility` | string | O | `public`, `private`. 새 서버는 `private` | 현재 구현 |
| `members_can_invite` | boolean | O | 멤버 누구나 초대할 수 있는지. 새 서버는 `true` | 현재 구현 |

```json
{
  "server_id": "s_1",
  "name": "새벽 스쿼드",
  "owner_user_id": "u_1",
  "game": null,
  "visibility": "private",
  "members_can_invite": true
}
```

### Category

카테고리.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `category_id` | string | O | 카테고리 ID | 제안 |
| `name` | string | O | 카테고리 이름 | 제안 |

```json
{
  "category_id": "cat_1",
  "name": "배틀그라운드"
}
```

### Channel

채널. `participants`, `langs`는 WebSocket `voice.updated` 이벤트와 이름을 맞췄다.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `channel_id` | string | O | 채널 ID | 명세 |
| `category_id` | string 또는 null | O | 속한 카테고리 ID. 없으면 `null` | 제안 |
| `name` | string | O | 채널 이름 | 제안 |
| `type` | string | O | `text`, `voice`, `announcement` | 제안 |
| `voice_room` | object | X | 사용 중인 음성방의 room_id, game, capacity, recruitment_title과 voice_participants. capacity는 null이고 game은 지정한 모집 게임 또는 방의 게임 키 | 현재 구현 |
| `participants` | integer 또는 null | O | 음성 채널의 현재 인원수. 다른 채널은 `null` | 제안 |
| `langs` | string 배열 또는 null | O | 음성 채널 참여자들의 언어. 다른 채널은 `null` | 제안 |

```json
{
  "channel_id": "c_2",
  "category_id": "cat_1",
  "name": "음성 1",
  "type": "voice",
  "participants": 2,
  "langs": ["ko", "en"]
}
```

### ServerInvite

서버 초대 링크.

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `code` | string | O | 초대 코드. 경로의 `{code}`에 사용 | 명세 |
| `invite_url` | string | O | 공유할 링크 | 제안 |
| `created_by` | string | O | 만든 사람의 사용자 ID | 제안 |
| `expires_at` | string(UTC 시각) 또는 null | O | 만료 시각. 만료 기한이 없으면 `null` | 결정 |
| `can_delete` | boolean | O | 내가 지울 수 있는지. 만든 사람과 서버 소유자만 `true` | 결정 |

```json
{
  "code": "Qm4Zt8",
  "invite_url": "https://<서비스 주소>/s/Qm4Zt8",
  "created_by": "u_1",
  "expires_at": "2027-01-07T11:30:00Z",
  "can_delete": true
}
```
