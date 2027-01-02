# 채널·통화·제재

[공통값](README.md) · [08 개인 통화](#p08) · [10 제재 기록](#p10) · [17 채널](#p17)

<a id="p17"></a>

## 17 채널과 권한

| 경로 | 요청하는 쪽 → 처리하는 쪽 | 입력 | 응답 |
|---|---|---|---|
| R054 `GET /servers/{server_id}` | 회원 웹 → 상철 | 경로만 | 200 [서버 상세](#detail) |
| R057 `POST /channels/{channel_id}/join` | 회원 웹 → 상철 → 영민 | 음성 채널 ID와 [공통 설정](room.md#join) | 201 [참여 결과](room.md#joined) |
| W25 `voice.updated` | 상철 → 서버 멤버의 개인 소켓 | [data](#voice) | 응답 없음 |

상철의 R054에서 문자 채널 `c_1`은 소희의 [메시지 경로](chat.md#p12)에, 음성 채널 `c_2`는 R057에 넣습니다. R057이 돌려준 `room_id`부터 방 API에 사용합니다. `channel_id`를 `room_id`로 대신 쓰지 않습니다.

[권한 함수 PR #210](https://github.com/kf-jungle/pingpong/pull/210)의 연결안은 `ChannelAccess.require(String userId, String channelId, ChannelPermission permission)`입니다. 인증한 회원 ID, 대상 채널 ID, `READ` 또는 `WRITE`를 순서대로 넘깁니다. 동기 호출이며 허용하면 `void`, 거절하면 `FORBIDDEN`입니다. `can`은 같은 입력으로 `boolean`을 돌려줍니다. 이 PR의 함수는 DM 참여·음성 접속·발언을 허용하는 근거로 쓰지 않습니다.

영민이 담당하는 멤버·역할 판정과 상철의 채널 규칙을 연결할 때는 서버에서 채널 소속을 확인합니다. 클라이언트가 보낸 권한값을 신뢰하지 않습니다. **아래는 음성 권한의 독립 개발용 Mock입니다.** 채널별로 접속과 발언을 각각 확인합니다. 아래 동작명을 #210의 `ChannelPermission`에 추가했다고 가정하지 않습니다.

<a id="access"></a>

### 음성 권한 검사 입력 · 상철 → 영민

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_id` | string | 필수 | 지호 | 세션의 회원 ID |
| `server_id` | string | 필수 | 상철 | 채널이 속한 서버 ID |
| `channel_id` | string | 필수 | 상철 | 요청 경로의 음성 채널 ID |
| `action` | string | 필수 | 상철 | `connect`는 접속, `speak`는 발언 |

<a id="decision"></a>

### 음성 권한 검사 결과 · 영민 → 상철

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `allowed` | boolean | 필수 | 영민 | 이번 동작의 허용 여부만 반환. `false` 또는 확인 실패 시 허용하지 않음 |

<a id="detail"></a>

### R054 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `server` | [server](#server) | 필수 | 상철 | 현재 서버 |
| `voice_rooms_enabled` | boolean | 선택 | 상철 | `true`이면 서버 음성방 입장과 파티 모집을 지원. 생략하면 기존 채널 방식 유지 |
| `can_create_channel` | boolean | 필수 | 상철 | `true`일 때만 카테고리와 채널 추가 버튼을 표시. 서버가 요청마다 다시 확인 |
| `categories` | [category](#category)[] | 필수 | 상철 | 카테고리가 없으면 `[]` |
| `channels` | [channel](#channel)[] | 필수 | 상철 | 볼 수 있는 채널만 포함. 없으면 `[]` |
| `members` | [user](chat.md#user)[] | 필수 | 영민 | 서버 멤버의 공개 정보. `status`는 아직 없음. 비밀번호 설정 여부 제외 |
| `onboarding` | [onboarding](#onboarding) | 필수 | 상철 | 가입 규칙과 환영 글 설정 |

<a id="server"></a>

### 서버

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `server_id` | string | 필수 | 상철 | 서버별 고유 ID |
| `name` | string | 필수 | 상철 | 서버 이름 |
| `game` | string 또는 null | 필수 | 상철 | 대표 게임 키. 고르지 않으면 `null` |
| `visibility` | string | 필수 | 상철 | 공개 범위. `public` 또는 `private` |
| `owner_user_id` | string | 필수 | 지호 | 소유자의 회원 ID를 상철이 연결. 10.13 진입은 로그인 회원 ID와 비교하고 R065·R066에서 다시 확인 |
| `game` | string 또는 null | 필수 | 상철 | 대표 게임 키. 고르지 않았으면 `null` |
| `visibility` | string | 필수 | 상철 | `public`, `private` |
| `members_can_invite` | boolean | 필수 | 상철 | `true`이면 멤버 누구나 서버 초대 링크를 만든다 |

<a id="onboarding"></a>

### 가입 안내

[저장과 가입 기준](../rest.md#server-onboarding)

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `rules` | string 또는 null | 필수 | 상철 | 이용 규칙. 없으면 `null` |
| `rules_version` | integer | 필수 | 상철 | 규칙의 번호. 읽었다고 저장할 때와 가입할 때 되돌려 보낸다 |
| `rules_unread` | boolean | 필수 | 상철 | `true`이면 서버 이름 옆에 빨간 점을 표시 |
| `can_edit` | boolean | 필수 | 상철 | `true`일 때만 고치는 칸을 표시. 서버가 요청마다 다시 확인 |
| `welcome_channel_id` | string 또는 null | 필수 | 상철 | 환영 글을 올릴 채널. `can_edit`이 `false`이면 `null` |
| `welcome_text` | string 또는 null | 필수 | 상철 | 환영 문구. `can_edit`이 `false`이면 `null` |

<a id="category"></a>

### 카테고리

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `category_id` | string | 필수 | 상철 | 채널 분류 ID |
| `name` | string | 필수 | 상철 | 분류 이름 |

<a id="channel"></a>

### 채널

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `channel_id` | string | 필수 | 상철 | R079·R080·R057의 경로에 사용 |
| `category_id` | string 또는 null | 필수 | 상철 | 미분류는 `null` |
| `name` | string | 필수 | 상철 | 채널 표시 이름 |
| `type` | string | 필수 | 상철 | `text`, `voice`, `announcement` |
| `participants` | integer 또는 null | 필수 | 상철 | 음성 채널 인원수. 다른 유형은 `null` |
| `langs` | string[] 또는 null | 필수 | 상철 | 음성 채널 언어 목록. 다른 유형은 `null` |

<a id="voice"></a>

### W25 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `channel_id` | string | 필수 | 상철 | 음성 채널 ID |
| `participants` | integer | 필수 | 상철 | 변경 후 현재 인원수 |
| `langs` | string[] | 필수 | 상철 | 변경 후 언어 목록 |

<a id="p08"></a>

## 08 1:1 DM에서 통화

지호가 [DM](chat.md#dm)의 참여 관계와 연락 가능 여부를 확인하고 통화방과 발신·수신을 연결합니다. 회원 세션으로 요청합니다. 호출자마다 받은 토큰은 본인에게만 전달합니다.

| 경로 | 요청 | 응답 | 개인 소켓 |
|---|---|---|---|
| R111 `POST /dms/{channel_id}/call` | 발신자 [공통 설정](room.md#join) | 201 [참여 결과](room.md#joined) | 수신자에게 W21 `call.incoming` |
| R112 `POST /calls/{room_id}/accept` | 수신자 [공통 설정](room.md#join) | 201 같은 방, 다른 참여자의 [참여 결과](room.md#joined) | 발신자에게 W22 `call.accepted` |
| R113 `POST /calls/{room_id}/decline` | 수신자, 본문 없음 | 204 | 발신자에게 W23 `call.ended` |

종료된 통화에 대한 수락·거절은 410 `CALL_ENDED`입니다. 통화 종료와 DM 숨김은 별도 동작입니다.

<a id="incoming"></a>

### W21 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 통화 서버 | DM의 `channel_id`와 구분. 수락·거절 경로에 사용 |
| `from_user` | [caller](#caller) | 필수 | 지호 | 발신자의 공개 정보만 포함 |

<a id="caller"></a>

### 발신자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_id` | string | 필수 | 지호 | 회원 ID |
| `nickname` | string | 필수 | 지호 | 화면에 표시할 이름 |
| `tag` | string | 필수 | 지호 | 숫자 네 자리 문자열 |

<a id="accepted"></a>

### W22 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 통화 서버 | W21의 통화방 ID |

<a id="ended"></a>

### W23 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 통화 서버 | 종료된 통화방 ID |
| `reason` | string | 필수 | 지호 | `declined` 거절, `no_answer` 무응답, `hung_up` 종료 |

<a id="p10"></a>

## 10 제재 집행과 감사 기록

영민이 `/servers/{server_id}/bans/{user_id}`에서 R126 `PUT`(차단) 또는 R127 `DELETE`(해제)를 확정한 뒤 지호에게 [이 객체](../../../contracts/examples/moderation.applied.json)를 전달합니다. 아래는 **두 담당자 사이의 내부 Mock**입니다. `recordSanction`에 넘기는 이 객체는 집행 성공을 뜻합니다. 지호는 기록 성공 여부를 `boolean`으로 반환합니다. 기록이 실패해도 이미 이뤄진 제재를 반복하지 않습니다. R128 `GET /servers/{server_id}/audit-logs`에서 추적할 기준이며, 공개 조회 응답이나 실제 보관 정책으로 쓰지 않습니다.

<a id="action"></a>

### 확정된 집행 한 건

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `action_id` | string | 필수 | 영민 | 집행마다 한 번 생성. 재전달에도 유지하고 같은 ID는 한 건으로 처리 |
| `server_id` | string | 필수 | 상철 | 해당 서버 ID |
| `actor_user_id` | string | 필수 | 지호 | 서버에서 인증한 실행자의 회원 ID |
| `target_user_id` | string | 필수 | 지호 | 영민이 경로의 대상 회원 ID를 전달 |
| `action` | string | 필수 | 영민 | `ban` 또는 `unban`. 경고와 거절은 집행으로 보내지 않음 |
| `applied_at` | string | 필수 | 영민 | 집행 확정 시각 UTC. 재전달 시 유지 |

[서버와 입장 예시](../p0/glossary-server-translation.md) · [DM 통화 예시](../p0/auth-profile-call.md) · [이벤트 예시](../websocket.md)
