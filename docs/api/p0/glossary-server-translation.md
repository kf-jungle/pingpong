# P0 요청·응답: 용어집·서버·채널·번역 (상철, 19개)

> 팀 노션 문서(2026-12-24 16:56 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 19개다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| POST | `/rooms/draft` | 자연어로 방 설정 초안 생성 | 200 | 있음 |
| POST | `/rooms/{room_id}/invite-message` | 고른 언어와 말투로 초대 문구 생성 | 200 | 있음 |
| GET | `/games` | 지원 게임·맵 목록 | 200 | 있음 |
| GET | `/glossary` | 게임의 기본 용어 목록 | 200 | 있음 |
| GET | `/rooms/{room_id}/glossary` | 방 용어 목록 | 200 | 있음 |
| POST | `/rooms/{room_id}/glossary` | 용어 등록, 오역 교정 | 201, 200 | 있음 |
| POST | `/rooms/{room_id}/glossary/preview` | 용어 번역 미리 보기. 저장하지 않음 | 200 | 있음 |
| POST | `/servers` | 서버 생성 | 201 | 있음 |
| GET | `/servers` | 내 서버 목록 | 200 | 있음 |
| GET | `/servers/{server_id}` | 서버, 카테고리, 채널, 멤버 조회 | 200 | 있음 |
| POST | `/servers/{server_id}/categories` | 카테고리 생성 | 201 | 있음 |
| POST | `/servers/{server_id}/channels` | 채널 생성 | 201 | 있음 |
| POST | `/channels/{channel_id}/join` | 음성 채널 입장 | 201 | 있음 |
| POST | `/servers/{server_id}/invites` | 서버 초대 링크 생성 | 201 | 있음 |
| GET | `/servers/{server_id}/invites` | 유효한 초대 링크 목록 | 200 | 있음 |
| DELETE | `/servers/{server_id}/invites/{code}` | 서버 초대 링크 만료 | 204 | 없음 |
| GET | `/server-invites/{code}` | 서버 초대 정보 조회 | 200 | 있음 |
| POST | `/server-invites/{code}/join` | 초대로 서버 가입 | 201, 200 | 있음 |
| POST | `/channels/{channel_id}/translations` | 메시지 여러 건 번역 | 200 | 있음 |

## 방 초안과 초대 문구

### POST /rooms/draft

자연어로 방 설정 초안 생성. 인증: User

**성공**

- `200` 초안 생성. 방은 아직 만들지 않음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `text` | string | O | 원하는 방을 설명한 문장. 최대 200자. 언어는 따로 보내지 않음 | 명세 |

```json
{
  "text": "칼바람 할 사람"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 방 이름. 티어, 게임 서버, 게임 방식처럼 칸이 없는 조건도 여기에 남김 | 명세 |
| `game` | string 또는 null | O | 게임 키. 문장에서 찾지 못하면 `null` | 명세 |
| `map` | string 또는 null | O | 맵 키. 문장에서 찾지 못하면 `null` | 명세 |
| `capacity` | integer 또는 null | O | 정원. 문장에서 찾지 못하면 `null` | 명세 |
| `visibility` | string 또는 null | O | 공개 범위. 문장에서 알 수 없으면 `null` | 명세 |

```json
{
  "name": "칼바람 할 사람",
  "game": "lol",
  "map": null,
  "capacity": null,
  "visibility": null
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 문장이 비었거나 200자를 넘음 |
| 422 | `CONSENT_REQUIRED` | 계정의 AI 처리 동의가 꺼져 있거나(`false`) 아직 동의하지 않음(`null`). 문장을 AI로 보내지 않는다. `PATCH /me`로 동의한 뒤 다시 요청 |
| 429 | `AI_LIMIT_REACHED` | 오늘 쓸 수 있는 [AI 횟수](../ai-interface.md#ai-daily-limit)를 다 씀 |
| 502 | `AI_FAILED` | 초안 생성 실패 |

**참고**

- 사용자가 초안을 확인하고 `POST /rooms`를 호출해야 방이 만들어진다.
- 서버는 문장에서 찾은 값만 준다. `null`인 값은 화면이 기본값으로 채우고 `안 적은 항목`으로 묶어 보인다. 공개 범위의 기본값은 의도하지 않은 공개를 막기 위해 `private`이다. 게임은 기본값 없이 고르게 한다.

### POST /rooms/{room_id}/invite-message

방 이름과 게임으로 한 줄 초대 문구 생성. 인증: Participant

**성공**

- `200` 문구 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `lang` | string | O | 문구를 만들 언어 | 명세 |
| `tone` | string | O | 말투. `friendly`는 친근하게, `plain`은 담백하게 | 명세 |

```json
{
  "lang": "en",
  "tone": "friendly"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `lang` | string | O | 문구의 언어 | 명세 |
| `text` | string | O | 초대 문구. 한 줄, 최대 120자 | 명세 |

```json
{
  "lang": "en",
  "text": "ARAM, anyone's welcome. Hop in!"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 언어나 말투가 없거나 모르는 값 |
| 429 | `AI_LIMIT_REACHED` | 오늘 쓸 수 있는 [AI 횟수](../ai-interface.md#ai-daily-limit)를 다 씀 |
| 502 | `AI_FAILED` | 문구 생성 실패 |

**참고**

- 방 이름과 게임은 서버가 `room_id`로 조회한다. 초대 링크는 AI에 보내지 않고, 화면이 문구 다음 줄에 붙여 복사한다.
- 문구는 저장하지 않는다.

## 게임과 용어집

### GET /games

지원 게임·맵 목록. 인증: Public

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 지원 게임 | 제안 |
| `items[].game` | string | O | 게임 키 | 명세 |
| `items[].name` | string | O | 게임 표시 이름 | 제안 |
| `items[].maps` | object 배열 | O | 맵 목록. 없으면 빈 배열 | 제안 |
| `items[].maps[].map` | string | O | 맵 키 | 명세 |
| `items[].maps[].name` | string | O | 맵 표시 이름 | 제안 |

```json
{
  "items": [
    {
      "game": "pubg",
      "name": "배틀그라운드",
      "maps": [
        {
          "map": "erangel",
          "name": "에란겔"
        }
      ]
    }
  ]
}
```

**참고**

- `POST /rooms`가 받는 게임, 맵과 같은 목록이다. 전체 예시는 [`games.response.json`](../../../contracts/glossary/games.response.json)에 있다.

### GET /glossary

게임의 기본 용어 목록. 인증: Public

**성공**

- `200` 조회 성공. 등록된 용어가 없는 게임이면 `items`는 빈 배열

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `game` | string | O | 게임 키 | 명세 |
| `map` | string | X | 맵 키. 생략하면 그 게임의 모든 맵 용어를 넣음 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 기본 용어 | 제안 |
| `items[].source_text` | string | O | 원래 표현 | 명세 |
| `items[].source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `items[].meaning` | string 또는 null | O | 뜻 | 명세 |
| `items[].translations` | object(언어 코드별 string) | O | 언어 코드별 번역 표현 | 명세 |

```json
{
  "items": [
    {
      "source_text": "개피",
      "source_lang": "ko",
      "meaning": "체력이 거의 없음",
      "translations": {
        "en": "one shot",
        "zh": "残血"
      }
    }
  ]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | `game`이 없음 |

**참고**

- 그 게임의 용어를 한 번에 모두 준다. 검색은 화면이 받은 목록 안에서 한다. ([이유](../../features/PP-56.md))
- 같은 말이 여러 범위에 있으면 가장 좁은 범위(맵 > 게임 > 방식 > 장르 > 공통)의 용어만 준다. 워커가 쓰는 용어와 같은 규칙이다.
- 기본 용어는 참여자가 등록한 것이 아니므로 `term_id`와 `created_by`를 넣지 않는다.

### GET /rooms/{room_id}/glossary

방 용어 목록. 인증: Participant

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Term` 배열 | O | 이 방에서 등록·교정한 용어 중 지금 게임에서 쓰는 것. `all_games`가 `true`면 모든 게임에서 쓴다. 다른 게임에서 등록한 용어는 그 게임으로 돌아오면 다시 나온다 | 제안 |
| `items[].alias_of` | string 또는 null | O | 팀원을 부르는 별명이면 그 사람의 닉네임. 이때 `translations`도 모두 이 닉네임이다. 별명이 아니면 `null` | 현재 구현 |

```json
{
  "items": [
    {
      "term_id": "t_1",
      "source_text": "개피",
      "source_lang": "ko",
      "meaning": "체력이 거의 없음",
      "translations": {
        "en": "one shot",
        "zh": "残血"
      },
      "alias_of": null,
      "all_games": false,
      "created_by": "p_1"
    }
  ]
}
```

### POST /rooms/{room_id}/glossary

용어 등록, 오역 교정. 인증: Participant

**성공**

- `201` 새 용어 등록
- `200` 기존 용어 수정

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `source_text` | string | O | 최대 100자. 공백을 뺀 내용 필수 | 현재 구현 |
| `source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `meaning` | string | X | [등록 요청](../../../backend/src/main/java/com/pingpong/api/glossary/RegisterTermRequest.java) 기준 200자 이하. [웹은 유지할 때 생략](../general/commands.md#p18)하고 삭제할 때 빈 문자열을 보낸다. 서버 내부의 `null`은 기존 뜻 유지 | 현재 구현 |
| `translations` | object(언어 코드별 string) | O | [저장 검사](../../../backend/src/main/java/com/pingpong/api/glossary/RoomTermService.java) 기준 원문 언어를 제외하고 1개 이상. 번역은 각각 100자 이하, 빈 값 금지. 별명이면 서버가 닉네임으로 채우므로 빈 객체 | 현재 구현 |
| `old_translations` | object(언어 코드별 string) | X | 화면에서 보고 있던 기존 번역. 그사이 다른 사람이 바꿨는지 확인하는 데 사용 | 명세 |
| `all_games` | boolean | X | 모든 게임에서 쓰면 `true`, 방의 지금 게임에서만 쓰면 `false`. 생략하면 새 용어는 `false`, 있던 용어는 그대로. 게임을 고르지 않은 서버 음성방(`game`이 `voice`)에서는 보낸 값과 상관없이 `true`로 저장 | 명세 |
| `game` | string | X | 화면에서 보고 있던 방의 게임. 그사이 바뀌었으면 저장하지 않는다. 생략하면 확인하지 않음 | 명세 |
| `alias_participant_id` | string | X | 팀원을 부르는 별명이면 그 사람의 참여자 ID. 지금 방에 있는 사람만 고를 수 있다. 보내지 않으면 별명이 아닌 용어로 저장한다 | 현재 구현 |

```json
{
  "source_text": "개피",
  "source_lang": "ko",
  "meaning": "체력이 거의 없음",
  "translations": {
    "en": "one shot",
    "zh": "残血"
  },
  "old_translations": {
    "en": "dog blood"
  }
}
```

**응답**

`Term` 객체를 반환한다.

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
  "alias_of": null,
  "all_games": false,
  "created_by": "p_1"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 409 | `ROOM_GAME_CHANGED` | `game`이 방의 지금 게임과 다름. 사용자가 쓰는 곳을 다시 확인하고 저장하게 한다 |
| 409 | `TERM_CONFLICT` | `old_translations`에 넣은 번역이 지금과 다르거나, 거기에 없는 언어를 그사이 다른 사람이 방에서 등록함 |
| 422 | `INVALID_REQUEST` | 원래 표현이나 번역이 비었거나 100자를 넘음, 뜻이 200자를 넘음, 원래 언어의 번역을 보냄, 별명에 번역을 함께 보냄 |
| 404 | `NOT_FOUND` | `alias_participant_id`가 지금 방에 없는 사람임 |
| 403 | `FORBIDDEN` | 기존 용어를 수정할 `glossary_edit` 권한이 없음 |

**참고**

- 이미 등록된 용어면 보낸 언어의 번역 표현만 덮어쓴다. `source_lang`이 같고 띄어쓰기와 대소문자를 무시한 `source_text`가 같으면 같은 용어다.
- 지금 게임에서만 쓰던 용어를 `all_games: true`로 바꿀 때 모든 게임용으로 등록한 같은 말이 있으면 하나로 합친다. 보내지 않은 언어의 번역과 뜻은 지금 게임의 것을 먼저 쓰고, 없으면 합쳐지는 용어의 것을 남긴다.
- `old_translations`를 보내지 않으면 비교하지 않고 덮어쓴다. 화면이 본 번역이 없으면 빈 객체를 보내며, 그 언어의 번역이 이미 방에 있으면 거절한다. 용어집 목록은 방에서 넣은 번역만 주므로, 거기에 없는 기본 번역이 있어도 거절하지 않는다.
- **별명**　[요청 예시](../../../contracts/glossary/alias.register.request.json). “찬영”처럼 팀원을 부르는 말이다. 모든 언어의 번역이 그 사람의 닉네임이 되고, `all_games`와 상관없이 모든 게임에서 쓴다. 서버는 그 사람의 회원 ID를 함께 저장해 음성 명령의 대상을 찾는 데 쓰며, 응답에는 넣지 않는다. 게스트는 닉네임으로만 찾는다.
  - 용어집을 저장하고 불러올 때 별명의 주인도 함께 옮긴다. 그 회원이 지금 방에 있으면 저장할 때의 닉네임 대신 지금 닉네임을 쓴다. 나중에 들어온 사람의 닉네임은 용어집이 다음에 바뀔 때 반영한다.
  - 별명을 `alias_participant_id` 없이 다시 저장하면 별명이 아닌 용어가 되고, 보내지 않은 언어에 있던 닉네임은 지운다.
- 방 전체에 WebSocket `glossary.updated`를 보낸다. 다음 발화부터 적용한다.

### DELETE /rooms/{room_id}/glossary/{term_id}

등록 용어 삭제. 다음 발화부터 기본 용어로 돌아간다. 모든 게임용으로 등록한 같은 말이 있으면 그것을 쓴다. P1이지만 MVP에 넣었다(PP-23). 인증: 등록자 또는 Host

**성공**

- `204` 삭제 성공. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 등록자도 방장도 아님 |
| 404 | `NOT_FOUND` | 이 방에 없는 용어. 이미 지웠을 때도 같음 |
| 409 | `ROOM_GAME_CHANGED` | 다른 게임의 용어. 지우려는 사이 방장이 게임을 바꿈 |

**참고**

- 방 전체에 `action`이 `delete`인 WebSocket `glossary.updated`를 보낸다.

<a id="glossary-sets"></a>

### GET /glossary-sets

내 용어집과 지금 속한 서버의 용어집 목록. 최근에 저장한 것부터 준다. P1. 인증: User

**응답** `200`. [예시](../../../contracts/glossary/sets.response.json)

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 볼 수 있는 용어집 | 명세 |
| `items[].glossary_set_id` | string | O | 용어집 ID | 명세 |
| `items[].name` | string | O | 이름. 같은 이름이 여러 개일 수 있음 | 명세 |
| `items[].server` | object 또는 null | O | 서버 용어집이면 `server_id`와 `name`, 내 용어집이면 `null` | 명세 |
| `items[].game` | string 또는 null | O | 한 게임에서만 쓰는 용어가 있으면 그 게임. 모두 모든 게임용이면 `null` | 명세 |
| `items[].term_count` | integer | O | 용어 수 | 명세 |
| `items[].created_at` | string | O | 저장한 시각 | 명세 |
| `items[].can_delete` | boolean | O | 내가 지울 수 있는지 | 명세 |
| `save_to` | object 배열 | O | 내가 용어집을 저장할 수 있는 서버의 `server_id`와 `name` | 명세 |

### GET /glossary-sets/{glossary_set_id}

용어집에 들어 있는 용어. 불러오기 전에 내용을 확인한다. P1. 인증: User. 내 용어집이거나 지금 속한 서버의 용어집이어야 한다. `manage_glossary`는 필요하지 않다.

**응답** `200`. [예시](../../../contracts/glossary/set.terms.response.json)

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 들어 있는 용어 | 명세 |
| `items[].source_text` | string | O | 원래 표현 | 명세 |
| `items[].source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `items[].meaning` | string 또는 null | O | 뜻. 적지 않았으면 `null` | 명세 |
| `items[].translations` | object(언어 코드별 string) | O | 번역 표현 | 명세 |
| `items[].alias_of` | string 또는 null | O | 팀원을 부르는 별명이면 저장할 때의 닉네임. 별명이 아니면 `null` | 현재 구현 |

- `404 NOT_FOUND` 없거나 볼 수 없는 용어집

### POST /glossary-sets

방에서 지금 쓰는 등록 용어를 새 용어집으로 복사한다. 게임 기본 용어와 다른 게임에서 등록해 숨은 용어는 넣지 않는다. P1. 인증: User. 그 방의 참여자여야 한다.

**요청** [예시](../../../contracts/glossary/set.create.request.json)

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 1~40자. 앞뒤 공백은 지움 | 명세 |
| `room_id` | string | O | 용어를 복사할 방 | 명세 |
| `server_id` | string | X | 서버 용어집으로 저장할 서버. 생략하면 내 용어집 | 명세 |
| `game` | string | X | 화면에서 보고 있던 방의 게임. 그사이 바뀌었으면 저장하지 않는다. 생략하면 확인하지 않음 | 명세 |

**응답** `201`. 위 `items[]`의 객체 하나.

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않음 |
| 403 | `FORBIDDEN` | 그 방의 참여자가 아니거나, 서버의 소유자·관리자·[`manage_glossary`](../rest.md#custom-roles)가 켜진 역할이 아님 |
| 409 | `ROOM_GAME_CHANGED` | `game`이 방의 지금 게임과 다름 |
| 422 | `INVALID_REQUEST` | 이름이 비었거나 40자를 넘음, 방에 저장할 용어가 없음 |

### DELETE /glossary-sets/{glossary_set_id}

저장한 용어집 삭제. 이미 불러온 방의 용어는 남는다. P1. 인증: 내 용어집은 본인, 서버 용어집은 저장과 같은 권한

- `204` 삭제 성공. 응답 본문 없음
- `403 FORBIDDEN` 볼 수는 있지만 지울 권한이 없음
- `404 NOT_FOUND` 없거나 볼 수 없는 용어집

### POST /rooms/{room_id}/glossary-sets

저장한 용어집의 용어를 방에 복사한다. 나중에 원본을 지우거나 서버에서 나가도 방의 용어는 남는다. P1. 인증: Host. 내 용어집이거나 지금 속한 서버의 용어집이어야 한다.

**요청** [예시](../../../contracts/glossary/set.load.request.json)

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `glossary_set_id` | string | O | 불러올 용어집 | 명세 |

**응답** `200`. [예시](../../../contracts/glossary/set.load.response.json)

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `added` | integer | O | 방에 넣은 용어 수. `hidden`을 포함 | 명세 |
| `kept` | integer | O | 방에 같은 말이 이미 있어 방의 용어를 그대로 둔 수 | 명세 |
| `hidden` | integer | O | 넣었지만 방의 지금 게임이 달라 숨은 수. 게임을 바꾸면 보임 | 명세 |

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 방장이 아님 |
| 404 | `NOT_FOUND` | 없거나 볼 수 없는 용어집. 게스트 방장도 같음 |

**참고**

- 같은 말은 `source_lang`이 같고 띄어쓰기와 대소문자를 무시한 `source_text`가 같은 용어다. 방의 것이 모든 게임용이거나 불러올 용어와 같은 게임용이면 방의 것을 둔다. 모든 게임용을 불러올 때는 방의 지금 게임용과 비교한다.
- 하나라도 넣었으면 방 전체에 `action`이 `reload`인 WebSocket `glossary.updated`를 한 번 보낸다. 다음 발화부터 적용한다.

### POST /rooms/{room_id}/glossary/preview

용어 번역 미리 보기. 저장하지 않음. 인증: Participant

**성공**

- `200` 미리 보기 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `source_text` | string | O | 최대 100자. 공백을 뺀 내용 필수 | 현재 구현 |
| `source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `meaning` | string | O | [미리보기 요청](../../../backend/src/main/java/com/pingpong/api/glossary/PreviewTermRequest.java) 기준 200자 이하. 공백을 뺀 내용 필수 | 현재 구현 |
| `target_lang` | string | X | 번역할 언어. 생략하면 한국어 원문은 영어, 그 밖의 원문은 한국어 | 현재 구현 |

```json
{
  "source_text": "개피",
  "source_lang": "ko",
  "meaning": "체력이 거의 없음"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `translations` | object(언어 코드별 string) | O | 새로 만든 언어별 번역 표현 | 명세 |
| `old_translations` | object(언어 코드별 string) | O | 지금 적용 중인 번역 표현. 없으면 빈 객체 | 명세 |
| `old_meaning` | string 또는 null | O | 이 방에서 적은 뜻. 없으면 `null`이며, 기본 용어의 뜻은 주지 않는다 | 제안 |

```json
{
  "translations": {
    "en": "one shot",
    "zh": "残血"
  },
  "old_translations": {
    "en": "dog blood"
  },
  "old_meaning": null
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 원래 표현이나 뜻이 비었거나, 원래 표현이 100자 또는 뜻이 200자를 넘거나, `target_lang`이 `source_lang`과 같음 |
| 429 | `AI_LIMIT_REACHED` | 오늘 쓸 수 있는 [AI 횟수](../ai-interface.md#ai-daily-limit)를 다 씀 |
| 502 | `AI_FAILED` | 번역 생성 실패. 사용자가 번역 표현을 직접 입력해 등록할 수 있음 |

**참고**

- 번역은 한 언어로만 만든다. '통역 확인 요청'으로 고칠 때는 청자가 들은 언어를 `target_lang`으로 보낸다. 응답 예시처럼 여러 언어를 한 번에 만드는 것은 이후 확장이다.
- 저장할 때 `old_translations`를 용어 등록 API에 그대로 보낸다.

## 서버와 채널

### POST /servers

서버 생성. 만든 사람이 소유자가 되고 멤버 명단에도 들어간다. 인증: User

**성공**

- `201` 서버 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 서버 이름. 앞뒤 공백을 빼고 1~26자 | 현재 구현 |
| `template` | string | X | 처음에 만들 채널 구성. `empty`, `friends`, `community`. 생략하면 `empty` | 현재 구현 |

```json
{
  "name": "새벽 스쿼드",
  "template": "friends"
}
```

템플릿은 만들 때 한 번만 적용한다. 템플릿을 고쳐도 이미 만든 서버는 바뀌지 않는다.

| `template` | 만드는 것 |
|---|---|
| `empty` | 없음 |
| `friends` | 카테고리 없이 글 `일반`, 음성 `로비` |
| `community` | `안내`: 공지 `공지` / `라운지`에 글 `일반`과 음성 `로비` / `파티`에 글 `파티 모집`과 음성 `파티 1` |

**응답**

`Server` 객체를 반환한다. 채널은 `GET /servers/{server_id}`로 읽는다.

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

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 이름 규칙 위반, 모르는 템플릿 |

### GET /servers

내 서버 목록. 인증: User

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Server` 배열 | O | 가입한 서버. 가입한 순서 | 현재 구현 |

```json
{
  "items": [
    {
      "server_id": "s_1",
      "name": "새벽 스쿼드",
      "owner_user_id": "u_1",
      "game": null,
      "visibility": "private",
      "members_can_invite": true
    }
  ]
}
```

### GET /servers/{server_id}

서버, 카테고리, 채널, 멤버 조회. 인증: Member

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `server` | `Server` | O | 서버 정보 | 현재 구현 |
| `voice_rooms_enabled` | boolean | X | 서버 안에서 음성방 입장과 파티 모집 지원. 기존 서버에서는 생략 | 현재 구현 |
| `can_create_channel` | boolean | O | 내가 카테고리와 채널을 만들 수 있는지. 지금은 소유자만 `true` | 현재 구현 |
| `categories` | `Category` 배열 | O | 카테고리. 만든 순서이며 없으면 빈 배열 | 현재 구현 |
| `channels` | `Channel` 배열 | O | 채널. 만든 순서이며 없으면 빈 배열 | 현재 구현 |
| `members` | `User` 배열 | O | 멤버. 소유자가 먼저 나온다. `status`는 보내지 않는다. 활동 상태는 [멤버 목록](../rest.md#member-admin)에서 받는다 | 현재 구현 |
| `onboarding` | `Onboarding` | O | [가입 규칙과 환영 글](../rest.md#server-onboarding) | 현재 구현 |

```json
{
  "server": {
    "server_id": "s_1",
    "name": "새벽 스쿼드",
    "owner_user_id": "u_1",
    "game": null,
    "visibility": "private",
    "members_can_invite": true
  },
  "can_create_channel": true,
  "voice_rooms_enabled": true,
  "categories": [
    {
      "category_id": "cat_1",
      "name": "배틀그라운드"
    }
  ],
  "channels": [
    {
      "channel_id": "c_1",
      "category_id": "cat_1",
      "name": "모집",
      "type": "text",
      "participants": null,
      "langs": null
    },
    {
      "channel_id": "c_2",
      "category_id": "cat_1",
      "name": "음성 1",
      "type": "voice",
      "participants": 0,
      "langs": []
    },
    {
      "channel_id": "c_3",
      "category_id": null,
      "name": "공지",
      "type": "announcement",
      "participants": null,
      "langs": null
    }
  ],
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
  "onboarding": {
    "rules": "팀원을 존중하고 개인 정보를 공유하지 마세요.",
    "rules_version": 2,
    "rules_unread": false,
    "can_edit": true,
    "welcome_channel_id": "c_1",
    "welcome_text": "편하게 인사하고 파티를 찾아 보세요!"
  }
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 서버 멤버가 아니거나 없는 서버. 서버가 있는지 알리지 않으려고 구분하지 않는다 |

**참고**

- WebSocket `server.updated`를 받으면 이 API를 다시 호출한다. 이벤트는 아직 보내지 않는다.
- 음성방의 `participants`는 통화를 끈 사람을 포함한 입장 인원이다. 빈 방은 0명이며 `langs`는 빈 배열이다. [사용 중인 음성방 응답](../../../contracts/server/voice-active.response.json)의 `voice_room`은 빈 방에서 생략한다. 서버 멤버에게만 제공한다. 내보낸 사람에게는 모집 제목과 음성 참여자 명단을 숨기고, 본인의 `voice_room.reentry_denied`를 `true`로 응답한다. 다른 회원의 경우 `false`다. 현재 방에서 퇴장하기 전 서버 상세를 다시 조회해 대상 방의 재입장 제한을 확인한다. 최종 입장 권한은 입장 API에서 다시 검증한다.
- `recruitment_title`이 있으면 모집 목록에 표시한다. 서버 음성방의 `capacity`는 항상 `null`이다. 명단은 연결된 사람의 방 안 번호, 닉네임, 발화 언어로 한정한다.

### POST /servers/{server_id}/categories

카테고리 생성. 인증: Owner

**성공**

- `201` 카테고리 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 카테고리 이름. 앞뒤 공백을 빼고 1~26자 | 현재 구현 |

```json
{
  "name": "배틀그라운드"
}
```

**응답**

`Category` 객체를 반환한다.

```json
{
  "category_id": "cat_1",
  "name": "배틀그라운드"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 서버 소유자가 아님 |
| 422 | `INVALID_REQUEST` | 이름 규칙 위반 |

**참고**

- 서버 멤버에게 WebSocket `server.updated`를 보낸다. 아직 보내지 않는다.

### POST /servers/{server_id}/channels

채널 생성. 인증: Owner

**성공**

- `201` 채널 생성

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 채널 이름. 앞뒤 공백을 빼고 1~26자 | 현재 구현 |
| `type` | string | O | `text`, `voice`, `announcement` | 현재 구현 |
| `category_id` | string | X | 넣을 카테고리 ID. 생략하면 카테고리 없이 만든다 | 현재 구현 |

```json
{
  "name": "모집",
  "type": "text",
  "category_id": "cat_1"
}
```

**응답**

`Channel` 객체를 반환한다.

```json
{
  "channel_id": "c_1",
  "category_id": "cat_1",
  "name": "모집",
  "type": "text",
  "participants": null,
  "langs": null
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 서버 소유자가 아님 |
| 404 | `NOT_FOUND` | 없거나 다른 서버의 카테고리 |
| 422 | `INVALID_REQUEST` | 이름 규칙 위반, 모르는 채널 종류 |

**참고**

- 서버 멤버에게 WebSocket `server.updated`를 보낸다. 아직 보내지 않는다.

### POST /channels/{channel_id}/join

음성 채널 입장. 인증: Member

**성공**

- `201` 참여자 생성, 토큰 발급

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | X | 방에서 쓸 이름. 생략하면 프로필 이름 | 현재 구현 |
| `request_id` | string | X | 같은 입장 요청 재시도에 재사용하는 UUID v4 | 현재 구현 |
| `expected_room_id` | string | X | 입장할 기존 방. 방이 바뀌면 입장을 취소 | 현재 구현 |
| `from_recruitment` | boolean | X | 모집 경유 시 true. 기존 방 ID와 진행 중인 모집 필요 | 현재 구현 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `consents` | `Consents` | O | 동의 항목 | 명세 |
| `consents.ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `consents.voice_sample` | boolean | O | 목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장 | 명세 |
| `consents.transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |
| `voice_sample_id` | string | X | 등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용 | 명세 |

```json
{
  "speak_lang": "ko",
  "listen_lang": "ko",
  "consents": {
    "ai_processing": true,
    "voice_sample": true,
    "transcript": true
  },
  "voice_sample_id": "vs_123"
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
  "room_id": "r_9",
  "participant_id": "p_1",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 409 | `ROOM_SESSION_CHANGED` | 선택한 방이 바뀌었거나 모집이 끝남 |
| 409 | `IN_ROOM_ON_OTHER_DEVICE` | 다른 기기에서 같은 계정으로 방에 참여 중 |
| 403 | `ROOM_REENTRY_DENIED` | 방장이 내보낸 계정이 해당 방에 다시 입장하려 함 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의했지만 `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안) |
| 422 | `INVALID_REQUEST` | 음성 채널이 아님 |
| 403 | `FORBIDDEN` | 서버 멤버가 아님 |

**참고**

- 입장한 뒤에는 파티방과 같은 `/rooms/{room_id}` API를 쓴다.
- 서버 음성방에는 정원을 두지 않는다. 입장 시 게임을 지정하지 않고 방장이 모집을 시작할 때 선택할 수 있다.
- 최초 입장자가 방장이 된다. 이후 같은 채널에 입장하면 같은 방으로 연결한다. 마지막 사람이 나가면 방과 모집을 정리하고 채널은 유지한다. 다른 방의 변경은 서버 상세를 다시 조회한다.

## 서버 초대

### POST /servers/{server_id}/invites

서버 초대 링크 생성. 인증: 초대 권한

**요청 본문**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `expires_in` | string | O | 쓸 수 있는 기간. `day` 1일, `week` 7일, `never` 지울 때까지 | 결정 |

```json
{
  "expires_in": "week"
}
```

**성공**

- `201` 초대 링크 생성

**응답**

`ServerInvite` 객체를 반환한다.

```json
{
  "code": "Qm4Zt8",
  "invite_url": "https://<서비스 주소>/s/Qm4Zt8",
  "created_by": "u_1",
  "expires_at": "2027-01-07T11:30:00Z",
  "can_delete": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 초대할 권한이 없음 |
| 422 | `INVALID_REQUEST` | 기간이 없거나 정한 값이 아님 |

**참고**

- 한 사람은 서버마다 링크를 하나만 둔다. 새로 만들면 내가 만든 앞 링크는 만료된다.
- 모든 멤버가 만든다. 서버의 [`members_can_invite`](../rest.md#public-servers)가 `false`이면 소유자, 관리자, [역할](../rest.md#custom-roles)의 `create_invites`가 켜진 멤버만 만든다.
- 만든 사람이 초대할 권한을 잃으면 그 링크도 만료된 것으로 다룬다.

### GET /servers/{server_id}/invites

유효한 초대 링크 목록. 인증: 초대 권한

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `ServerInvite` 배열 | O | 유효한 초대 링크. 만든 순서로 정렬 | 결정 |

```json
{
  "items": [
    {
      "code": "Qm4Zt8",
      "invite_url": "https://<서비스 주소>/s/Qm4Zt8",
      "created_by": "u_1",
      "expires_at": "2027-01-07T11:30:00Z",
      "can_delete": true
    }
  ]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 초대할 권한이 없음 |

### DELETE /servers/{server_id}/invites/{code}

서버 초대 링크 만료. 인증: 생성자/Owner

**성공**

- `204` 만료 완료. 이미 만료된 링크도 같은 응답이다. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 만든 사람도 서버 소유자도 아님 |
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |

### GET /server-invites/{code}

서버 초대 정보 조회. 인증: Public

**성공**

- `200` 유효한 초대

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `server_id` | string | O | 서버 ID | 제안 |
| `name` | string | O | 서버 이름 | 제안 |
| `member_count` | integer | O | 멤버 수 | 제안 |
| `rules` | string 또는 null | O | 이용 규칙. 없으면 null | 현재 구현 |
| `rules_version` | integer | O | 규칙의 번호. 가입할 때 동의한 번호로 보낸다 | 현재 구현 |

```json
{
  "server_id": "s_1",
  "name": "새벽 스쿼드",
  "member_count": 12,
  "rules": "팀원을 존중하고 개인 정보를 공유하지 마세요.",
  "rules_version": 2
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |
| 410 | `INVITE_EXPIRED` | 만료된 코드 |

**참고**

- 로그인 없이 조회하므로 멤버 정보는 넣지 않는다. 필드 이름은 [공개 서버 목록](../rest.md#public-servers)과 맞췄다.

### POST /server-invites/{code}/join

초대로 서버 가입. 인증: User

**성공**

- `201` 서버 가입
- `200` 이미 가입한 서버 반환

**요청**

이전 웹은 본문 없이 보낸다. 규칙이 없는 서버만 그대로 가입한다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `expected_user_id` | string | O | 초대 화면을 연 회원. 로그인한 회원과 다르면 거절한다 | 현재 구현 |
| `rules_version` | integer | X | 읽고 동의한 규칙의 번호. 규칙이 있으면 필수 | 현재 구현 |

**응답**

`Server` 객체를 반환한다.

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

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `INVITE_NOT_FOUND` | 없는 코드 |
| 403 | `FORBIDDEN` | 초대 화면을 연 회원과 로그인한 회원이 다름 |
| 403 | `SERVER_BANNED` | 이 서버에서 차단됨 |
| 409 | `SERVER_RULES_NOT_AGREED` | 규칙에 동의하지 않았거나 그사이 규칙이 바뀜. 지금 규칙을 다시 받아 동의받는다 |
| 410 | `INVITE_EXPIRED` | 만료된 코드 |
| 422 | `INVALID_REQUEST` | 본문을 보냈지만 `expected_user_id`가 없음 |

**참고**

- 여러 번 보내도 한 번만 가입한다. 이미 멤버이면 규칙을 확인하지 않는다.
- 서버 멤버에게 WebSocket `server.updated`를 보낸다. 아직 보내지 않는다.

## 메시지 번역

### POST /channels/{channel_id}/translations

메시지 여러 건 번역. 인증: Channel

**성공**

- `200` 번역 처리 완료. 일부 메시지가 실패해도 200

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `message_ids` | string 배열 | O | 번역할 메시지 ID. 1개 이상 20개 이하 | 현재 구현 |
| `lang` | string | O | 번역할 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |

[공용 예시](../../../contracts/chat/translations.request.json)

```json
{
  "message_ids": ["m_1", "m_2", "m_3", "m_4"],
  "lang": "en"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | object 배열 | O | 요청한 순서대로 정렬한 번역 결과 | 현재 구현 |
| `items[].message_id` | string | O | 메시지 ID | 현재 구현 |
| `items[].status` | string | O | `ok`, `failed`, `skipped`, `limited`. 모르는 값이 오면 원문만 보인다 | 현재 구현 |
| `items[].text` | string 또는 null | O | 번역문. `ok`가 아니면 `null` | 현재 구현 |

| `status` | 뜻 | 다시 요청 |
|---|---|---|
| `ok` | 지금 원문의 번역문이 있다 | 필요 없음 |
| `failed` | AI가 답하지 못했거나 쓸 수 없는 답을 했다. 기다리는 사이 글이 바뀐 것도 여기에 든다 | 사람이 누르거나 대화를 다시 열면 |
| `skipped` | 번역할 글이 아니다. 내가 쓴 글, 이미 그 언어로 쓴 글, 작성자가 지금 AI 처리 안내에 동의하지 않은 글, 지운 글, 초대·환영 글, 이 채널에 없는 글 | 하지 않음 |
| `limited` | 요청한 사람이 오늘 새 번역 1,000번을 다 썼다 | 한국 시간 자정 뒤 사람이 누르거나 대화를 다시 열면 |

[공용 예시](../../../contracts/chat/translations.response.json)

```json
{
  "items": [
    {
      "message_id": "m_1",
      "status": "ok",
      "text": "Let's meet at 9 <@u_2>"
    },
    {
      "message_id": "m_2",
      "status": "failed",
      "text": null
    },
    {
      "message_id": "m_3",
      "status": "skipped",
      "text": null
    },
    {
      "message_id": "m_4",
      "status": "limited",
      "text": null
    }
  ]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 채널에 접근할 수 없음. 번역을 기다리는 사이 나가게 된 것도 같다 |
| 422 | `INVALID_REQUEST` | 메시지 ID가 없거나 20개를 넘음, 지원하지 않는 언어 |

**참고**

- 성공 여부는 HTTP 상태 코드와 메시지별 `status`를 함께 확인한다. 모든 메시지가 실패해도 200이고, 메시지마다 `failed`로 표시한다. 이 API만 부분 실패가 있다.
- 멘션(`<@user_id>`)은 번역하지 않고 유지한다. 빠지거나 바뀐 번역은 쓰지 않고 `failed`로 답한다.
- 번역 결과는 서버가 저장해 같은 언어로 읽는 사람이 함께 쓴다. 원문을 고치거나 지우면 저장한 번역도 지운다.
- 9초 안에 답한다. 그때까지 끝나지 않은 글은 `failed`이고, 늦게 끝난 번역은 저장해 다음 요청에 쓴다.
- AI에 보내는 글과 하루 횟수는 [AI 인터페이스](../ai-interface.md#chat-translation)에 있다.
