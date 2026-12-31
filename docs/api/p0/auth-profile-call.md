# P0 요청·응답: 로그인·내 정보·통화 (지호, 19개)

> 팀 노션 문서(2026-12-24 16:53 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 19개다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| GET | `/auth/google` | Google 로그인 시작 | 302 | 없음 |
| GET | `/auth/google/callback` | Google 로그인 결과 처리. 처음 온 사람은 가입 화면으로 이동 | 302 | 없음 |
| GET | `/auth/google/signup` | 가입 대기 중인 이메일 조회 | 200 | 있음 |
| POST | `/auth/google/signup` | Google 가입 완료 | 201 | 있음 |
| POST | `/auth/email/code` | 인증번호 이메일 발송 | 202 | 있음 |
| POST | `/auth/signup` | 이메일 가입 | 201 | 있음 |
| POST | `/auth/password/login` | 이메일·비밀번호 로그인 | 200 | 있음 |
| POST | `/auth/password/reset` | 인증번호로 비밀번호 재설정 | 204 | 없음 |
| POST | `/auth/logout` | 로그아웃 | 204 | 없음 |
| GET | `/me` | 내 정보 조회 | 200 | 있음 |
| PATCH | `/me` | 닉네임, 마지막 언어, AI 처리 동의 수정 | 200 | 있음 |
| PUT | `/me/password` | 비밀번호 변경 | 204 | 없음 |
| POST | `/rooms/{room_id}/livekit-token` | LiveKit 토큰 재발급 | 200 | 있음 |
| PATCH | `/rooms/{room_id}/participants/me/settings` | 발화·수신 언어와 통역 설정 변경 | 200 | 있음 |
| GET | `/rooms/{room_id}/metrics` | 이 방의 통역 지연 조회 | 200 | 있음 |
| POST | `/webhooks/livekit` | LiveKit 입장·퇴장 이벤트 수신 | 204 | 없음 |
| POST | `/dms/{channel_id}/call` | 1:1 음성 통화 발신 | 201 | 있음 |
| POST | `/calls/{room_id}/accept` | 1:1 통화 수락 | 201 | 있음 |
| POST | `/calls/{room_id}/decline` | 1:1 통화 거절 | 204 | 없음 |

## 로그인

### GET /auth/google

Google 로그인 시작. 인증: Public

**성공**

- `302` Google 로그인 화면으로 이동. 응답 본문 없음

**참고**

- 브라우저 주소 이동으로 호출한다. `fetch`로 호출하지 않는다.
- `Location` 헤더에 Google 인증 주소를 담는다. 요청 위조를 막기 위해 `state` 값을 만들어 함께 보낸다.
- Google에는 `openid email`만 요청한다. 이름과 사진은 받지 않는다. 로그아웃한 뒤 다른 계정을 고를 수 있게 항상 Google 계정 선택 화면을 띄운다.
- 시작하지 못하면 Google 대신 [로그인 화면으로 돌려보낸다](#google-로그인-실패).

### GET /auth/google/callback

Google 로그인 결과 처리. 처음 온 사람은 가입 화면으로 이동. 인증: Public

**성공**

| 상황 | 302로 이동하는 웹 주소 | 세션 |
|---|---|---|
| 기존 회원 | `/screens/login` | 로그인됨. 웹은 `GET /me`로 회원임을 확인하고 보던 초대나 `/screens/home`으로 보낸다 |
| 처음 온 사람 | `/screens/profile-setup` | 가입 대기 30분. 아직 회원이 아니라 로그인이 필요한 API는 401 |

<a id="google-로그인-실패"></a>

**실패**

화면 이동 중이라 JSON 오류를 보여 줄 수 없다. 302로 `/screens/login?error=코드`에 보낸다. 로그인 시작(`GET /auth/google`)도 같다.

| `error` | 발생하는 경우 |
|---|---|
| `LOGIN_FAILED` | 사용자가 취소함, `state` 불일치, Google이 확인하지 않은 이메일, Google 응답 실패, 서버에 Google 키가 없음 |
| `EMAIL_TAKEN` | 같은 이메일의 다른 계정이 있음. 자동으로 연결하지 않는다 |
| `LEAVE_ROOM_FIRST` | 이 브라우저가 방에 참여 중. 로그인하면 세션이 바뀌어 그 방으로 돌아갈 수 없으므로 먼저 막는다 |

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `code` | string | X | Google이 보내는 인증 코드. 성공할 때만 있음 | 현재 구현 |
| `state` | string | X | 로그인 시작 때 만든 값. 없거나 일치하지 않으면 `LOGIN_FAILED` | 현재 구현 |
| `error` | string | X | Google이 보내는 실패 사유. 예: `access_denied` | 현재 구현 |

**참고**

- `code`, `state`, `error`는 Google이 정한 이름이다. [Google OAuth 2.0 문서](https://developers.google.com/identity/protocols/oauth2/web-server)
- `code`가 주소에 붙으므로 이 요청의 주소를 로그에 남기지 않는다.

### GET /auth/google/signup

가입 대기 중인 이메일 조회. 인증: 가입 대기 세션

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `signup_id` | string | O | 이 가입 시도의 ID. 가입을 마칠 때 그대로 보낸다 | 현재 구현 |
| `email` | string | O | Google이 확인한 이메일. 가입 화면에 보여 주며 바꿀 수 없다 | 현재 구현 |

```json
{
  "signup_id": "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58",
  "email": "user@example.com"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 가입 대기가 없거나 30분이 지남. Google 로그인부터 다시 한다 |

### POST /auth/google/signup

Google 가입 완료. 인증: 가입 대기 세션

**성공**

- `201` 계정 생성과 로그인 완료. `Set-Cookie`로 세션 교체

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `signup_id` | string | O | 가입 대기 조회에서 받은 ID. 지금의 가입 대기와 다르면 가입하지 않는다 | 현재 구현 |
| `nickname` | string | O | 앞뒤 공백을 뺀 1~20자. 식별번호는 서버가 정함 | 현재 구현 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `terms_accepted` | boolean | O | 이용약관 동의. 반드시 `true` | 현재 구현 |
| `ai_processing` | boolean | O | 음성 사용 및 AI 통역 처리 동의. 반드시 `true` | 현재 구현 |
| `notice_version` | string | O | 가입 안내 버전. 지금은 `account-v2` | 현재 구현 |

[공용 예시](../../../contracts/account/google-signup.request.json)

```json
{
  "signup_id": "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58",
  "nickname": "민수",
  "speak_lang": "ko",
  "listen_lang": "ko",
  "terms_accepted": true,
  "ai_processing": true,
  "notice_version": "account-v2"
}
```

**응답**

[`MyProfile`](README.md#myprofile) 객체를 반환한다.

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "has_password": false,
  "email": "user@example.com",
  "speak_lang": "ko",
  "listen_lang": "ko",
  "ai_processing": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 가입 대기가 없거나 30분이 지났거나 `signup_id`가 지금의 가입 대기와 다름. Google 로그인부터 다시 한다 |
| 409 | `EMAIL_TAKEN` | 가입하는 사이 같은 이메일의 다른 계정이 생김 |
| 409 | `LEAVE_ROOM_FIRST` | 이 브라우저가 방에 참여 중 |
| 409 | `NICKNAME_TAKEN` | 그 닉네임의 번호 1만 개가 거의 차서 빈 번호를 찾지 못함 |
| 422 | `CONSENT_REQUIRED` | `terms_accepted` 또는 `ai_processing`이 `false` |
| 422 | `INVALID_REQUEST` | 닉네임 길이, 언어, 안내 버전 등 형식 오류 |

**참고**

- 같은 요청이 겹쳐도 계정은 하나다. 뒤에 처리한 요청은 이미 만든 계정으로 로그인한다.
- 두 탭에서 서로 다른 Google 계정으로 가입을 시작하면 마지막에 시작한 계정만 가입할 수 있다. 먼저 연 화면의 입력과 동의는 저장하지 않는다.
- 목소리 등록은 이 요청에 넣지 않는다. 가입한 뒤 선택해서 등록하고 건너뛸 수 있다.

### POST /auth/email/code

인증번호 이메일 발송. 인증: Public

**성공**

- `202` 발송 요청 접수

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 인증번호를 받을 이메일 | 제안 |
| `purpose` | string | O | `signup`(가입), `password_reset`(비밀번호 재설정) | 제안 |

```json
{
  "email": "user@example.com",
  "purpose": "signup"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `expires_at` | string(UTC 시각) | O | 인증번호 만료 시각 | 제안 |

```json
{
  "expires_at": "2026-12-30T12:05:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 이메일 형식이 잘못됨 |
| 429 | `TOO_MANY_REQUESTS` | 짧은 시간에 여러 번 요청함 |

**참고**

- 가입 여부와 관계없이 같은 응답을 보낸다. 다른 사람의 가입 여부를 알아낼 수 없게 하기 위해서다.

### POST /auth/signup

이메일 가입. 인증: Public

**성공**

- `201` 계정 생성. `Set-Cookie`로 로그인 세션 발급

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 인증번호를 받은 이메일 | 제안 |
| `code` | string | O | 이메일로 받은 인증번호. 앞자리 0을 유지하는 문자열 | 제안 |
| `password` | string | O | 비밀번호. 길이와 문자 규칙은 미정 | 제안 |
| `nickname` | string | O | 닉네임. 식별번호는 서버가 정함 | 제안 |

```json
{
  "email": "user@example.com",
  "code": "<인증번호>",
  "password": "<비밀번호>",
  "nickname": "민수"
}
```

**응답**

`User` 객체를 반환한다.

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "status": "online",
  "has_password": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `CODE_INVALID` | 인증번호가 다르거나 만료됨 |
| 409 | `EMAIL_TAKEN` | 이미 가입한 이메일. Google 가입자는 Google 로그인으로 안내 |
| 422 | `INVALID_REQUEST` | 비밀번호 또는 닉네임 규칙 위반 |

### POST /auth/password/login

이메일·비밀번호 로그인. 인증: Public

**성공**

- `200` 로그인 성공. `Set-Cookie`로 로그인 세션 발급

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 가입한 이메일 | 제안 |
| `password` | string | O | 비밀번호 | 제안 |

```json
{
  "email": "user@example.com",
  "password": "<비밀번호>"
}
```

**응답**

`User` 객체를 반환한다.

```json
{
  "user_id": "u_1",
  "nickname": "민수",
  "tag": "0427",
  "avatar_url": null,
  "status": "online",
  "has_password": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 이메일 또는 비밀번호가 다름. 어느 쪽이 틀렸는지는 알리지 않음 |
| 429 | `TOO_MANY_REQUESTS` | 로그인 시도가 너무 많음 |

### POST /auth/password/reset

인증번호로 비밀번호 재설정. 인증: Public

**성공**

- `204` 재설정 완료. 응답 본문 없음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 가입한 이메일 | 제안 |
| `code` | string | O | 이메일로 받은 인증번호 | 제안 |
| `new_password` | string | O | 새 비밀번호 | 제안 |

```json
{
  "email": "user@example.com",
  "code": "<인증번호>",
  "new_password": "<새 비밀번호>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `CODE_INVALID` | 인증번호가 다르거나 만료됨 |
| 422 | `INVALID_REQUEST` | 비밀번호 규칙 위반 |

**참고**

- 재설정하면 기존 로그인 세션을 모두 종료하는 방식을 제안한다.

### POST /auth/logout

로그아웃. 인증: User

**성공**

- `204` 세션 삭제. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |

**참고**

- 요청 본문은 없다. 서버는 세션을 지우고 쿠키를 만료시킨다.
- 이 기기의 세션만 지운다. 다른 기기의 로그인은 유지한다.
- 이 기기에서 참여 중인 방이 있으면 퇴장시킨다. 진행 중인 입장이 있으면 끝나기를 기다렸다가 퇴장시키고, 로그아웃이 먼저 끝나면 그 입장은 저장하지 않고 500을 반환한다. 다른 참여자에게는 직접 나간 것과 같은 `participant.left`를 보낸다.

## 내 정보

### GET /me

내 정보 조회. 인증: User

**성공**

- `200` 조회 성공

**응답**

[`MyProfile`](README.md#myprofile) 객체를 반환한다.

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
  "ai_processing": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |

**참고**

- 앱을 열 때 로그인 여부를 확인하는 용도로도 쓴다.
- 하루에 한 번 세션 ID를 바꾸고 쿠키를 다시 준다. 바뀐 뒤에는 이전 ID로 보낸 요청이 거절되므로, 앱을 열 때 이 응답을 받은 다음에 세션 쿠키를 쓰는 다른 요청을 보낸다.
- 회원 세션은 마지막으로 쓴 때부터 30일 동안 유지한다. 게스트 세션은 24시간이다.

### PATCH /me

닉네임, 마지막 언어, AI 처리 동의 수정. 인증: User

**성공**

- `200` 수정한 내 정보 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | X | 새 닉네임. 앞뒤 공백을 뺀 1~20자. 식별번호는 그대로 | 현재 구현 |
| `speak_lang` | string | X | 발화 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `listen_lang` | string | X | 수신 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `ai_processing` | boolean | X | AI 음성 처리 동의. `false`면 모든 기기의 참여 중인 방에서 퇴장시킨 뒤 응답. 퇴장에 실패하면 동의도 바꾸지 않는다 | 현재 구현 |
| `avatar_file_id` | string 또는 null | X | `POST /files`로 올린 이미지의 `file_id`. `null`이면 사진 삭제. 아직 지원하지 않아 보내면 422 | 제안 |
| `status` | string | X | 활동 상태. 값 목록은 미정. 아직 지원하지 않아 보내면 422 | 명세 |

```json
{
  "nickname": "민수"
}
```

**응답**

[`MyProfile`](README.md#myprofile) 객체를 반환한다.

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
  "ai_processing": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |
| 409 | `NICKNAME_TAKEN` | 새 닉네임과 내 식별번호의 조합을 이미 쓰고 있음 |
| 422 | `INVALID_REQUEST` | 닉네임 규칙 위반, 지원하지 않는 언어, `avatar_file_id`나 `status`를 보냄 |

**참고**

- 바꿀 필드만 보낸다.
- 언어를 바꿔도 이미 들어간 방의 언어는 그대로다. 다음 입장 화면의 처음 값으로 쓴다.
- 활동 상태를 지원하면 친구와 같은 서버 멤버에게 WebSocket `presence.updated`를 보낸다.

### PUT /me/password

비밀번호 변경. 인증: User

**성공**

- `204` 변경 완료. 응답 본문 없음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `current_password` | string | X | 현재 비밀번호. `has_password`가 `true`면 필수 | 제안 |
| `new_password` | string | O | 새 비밀번호 | 제안 |

```json
{
  "current_password": "<현재 비밀번호>",
  "new_password": "<새 비밀번호>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 현재 비밀번호가 다름 |
| 422 | `INVALID_REQUEST` | 비밀번호 규칙 위반 |

**참고**

- Google로만 가입한 사용자는 `has_password`가 `false`이므로 현재 비밀번호 없이 처음 설정한다.

## 통화와 통역 설정

### POST /rooms/{room_id}/livekit-token

LiveKit 토큰 재발급. 인증: Participant

**성공**

- `200` 새 토큰 발급

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `livekit_token` | string | O | 새 LiveKit 연결 토큰 | 명세 |

```json
{
  "livekit_token": "<livekit_token>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐) |
| 404 | `NOT_FOUND` | 방이 없음 |
| 422 | `CONSENT_REQUIRED` | AI 처리에 동의하지 않은 참여자의 통화 토큰 재발급 |

**참고**

- 요청 본문은 없다.

### PATCH /rooms/{room_id}/participants/me/settings

발화·수신 언어와 통역 설정 변경. 인증: Participant

**성공**

- `200` 변경한 전체 설정 반환. 목소리 복제는 이 경로로 바꾸지 않고 [전용 PUT](../voice-sample.md#설정과-보관)을 쓴다. 예시: [요청](../../../contracts/room/settings.request.json) · [응답](../../../contracts/room/settings.response.json)

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `speak_lang` | string | X | 발화 언어 | 명세 |
| `listen_lang` | string | X | 수신 언어 | 명세 |
| `interpretation_on` | boolean | X | 통역 사용 여부 | 명세 |

```json
{
  "listen_lang": "en"
}
```

**응답**

`Settings` 객체를 반환한다.

```json
{
  "speak_lang": "ko",
  "listen_lang": "en",
  "interpretation_on": true,
  "voice_clone_on": true
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐) |
| 422 | `INVALID_REQUEST` | 바꿀 필드가 하나도 없거나 지원하지 않는 언어 |

**참고**

- 바꿀 필드만 하나 이상 보낸다. 생략하면 기존 값을 유지하고 `null`은 보내지 않는다. 언어는 [공통 코드](README.md#13-형식)를 쓴다. 변경한 설정은 다음 발화부터 적용한다. 응답에는 현재 `voice_clone_on`도 포함한다.
- 발화 언어가 바뀌면 방 전체에 WebSocket `participant.updated`를 보낸다.
- 저장이 끝나면 워커에 Redis [`settings.updated`](../ai-interface.md)를 바뀐 필드만 담아 보낸다. 방 상태를 Redis에 쓰지 못해도 저장은 유지하고, 최대 6번 다시 시도한다. 모두 실패하면 다음 설정 변경, 입장, 퇴장 때 맞춘다. `room_token`도 Redis에 있으므로 Redis 전체가 멈추면 이 요청은 인증에서 거절된다.
- 음량, 음소거, 듣기 끄기, 원음 비율은 듣는 사람의 기기에서만 바꾸므로 이 API로 보내지 않는다.

### GET /rooms/{room_id}/metrics

이 방의 통역 지연 조회. 인증: Participant

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `directions` | object 배열 | O | 통역 방향별 결과. 기록이 없으면 빈 배열 | 제안 |
| `directions[].source_lang`, `target_lang` | string | O | 말한 언어와 통역한 언어 | 제안 |
| `directions[].utterance_count` | integer | O | 지연 계산에 사용한 발화 수 | 제안 |
| `directions[].interpreted` | integer | O | 통역음을 내보낸 발화 수 | 제안 |
| `directions[].original` | integer | O | 늦게 원음을 대신 들려준 발화 수 | 제안 |
| `directions[].live` | integer | O | 청자가 실시간 원음으로 들은 발화 수 | 제안 |
| `directions[].skipped` | integer | O | 아무 소리도 내보내지 않은 발화 수 | 제안 |
| `directions[].worker_latency_p50_ms` | integer 또는 null | O | 말끝부터 워커가 통역음을 내보낸 때까지의 중앙값(P50, 밀리초). 측정한 발화가 없으면 `null` | 제안 |
| `directions[].worker_latency_p95_ms` | integer 또는 null | O | 같은 시간의 95번째 백분위수(P95, 밀리초). 측정한 발화가 없으면 `null` | 제안 |

```json
{
  "directions": [
    {
      "source_lang": "ko",
      "target_lang": "en",
      "utterance_count": 18,
      "interpreted": 18,
      "original": 1,
      "live": 0,
      "skipped": 1,
      "worker_latency_p50_ms": 1142,
      "worker_latency_p95_ms": 1730
    }
  ]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐). 토큰이 남아 있어도 이미 퇴장한 참여자면 거절함 |

**참고**

- 워커가 통역음을 내보낸 때까지만 잰다. 청자 기기까지의 전송과 재생은 빠져 있어, 목표(첫 재생까지 P50 700ms, P95 1,000ms)를 지켰는지는 이 값만으로 판정하지 않는다.
- 이 방에 쌓인 기록 전체를 집계한다. 판마다 나누지 않는다.
- 통역음을 내보낸 발화만 지연에 쓴다. 너무 길어 중간에 끊은 발화는 말끝이 아니므로 `interpreted`에는 세고 지연에서는 뺀다.
- 예시 숫자는 형식 설명용이며 측정 결과가 아니다.

### POST /webhooks/livekit

LiveKit 입장·퇴장 이벤트 수신. 인증: Service

**성공**

- `204` 이벤트 처리 완료. 응답 본문 없음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `event` | string | O | 이벤트 이름. `participant_left`만 처리 | 제안 |
| `room` | object | X | LiveKit 방 정보. 방과 관련된 이벤트에만 포함 | 제안 |
| `room.name` | string | O | LiveKit 방 이름. PingPong의 `room_id`와 연결 | 제안 |
| `participant` | object | X | LiveKit 참여자 정보. 참여자 이벤트에만 포함 | 제안 |
| `participant.identity` | string | O | LiveKit 참여자 식별자. PingPong의 `participant_id`와 연결 | 제안 |
| `participant.kind` | string | X | 참여자 종류. 사람이면 생략되고, 통역 워커(`AGENT`)는 처리하지 않음 | 제안 |

```json
{
  "event": "participant_left",
  "room": {
    "name": "r_7"
  },
  "participant": {
    "identity": "p_1"
  }
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | `Authorization` 헤더의 서명 또는 본문 해시가 일치하지 않음 |

**참고**

- 서명을 검증한 사람 참여자의 `participant_left`는 PP-24의 `RoomPresenceScanner.onDisconnected(RoomParticipant)`에 즉시 전달한다. 별도 타이머나 직접 퇴장 처리 없이 방 소켓 종료와 같은 [복귀 규칙](room-friend-dm-file.md#임시방-복귀)을 적용한다.
- 요청 형식은 LiveKit이 정하므로 `snake_case`를 쓰지 않는다. 표에는 사용할 필드만 적었다.
- `Content-Type`은 `application/webhook+json`이다. `Authorization` 헤더의 JWT에 본문의 SHA-256 해시가 들어 있으므로, 본문을 변환하기 전의 원문으로 검증한다.
- LiveKit은 전송에 실패하면 여러 번 재시도하지만 도착을 보장하지 않는다. 같은 이벤트가 여러 번 와도 결과가 같고, 처리하지 않는 이벤트에도 204를 반환한다. 오류를 반환하면 재시도가 끝날 때까지 다음 이벤트가 늦어진다. [LiveKit 웹훅 문서](https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events/)

## 1:1 통화

### POST /dms/{channel_id}/call

1:1 음성 통화 발신. 인증: DM 참여자

**성공**

- `201` 통화방 생성, 발신자 입장

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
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
  "room_id": "r_7",
  "participant_id": "p_1",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의했지만 `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안) |
| 403 | `CANNOT_MESSAGE` | 상대에게 연락할 수 없음. 차단 여부는 알리지 않음 |
| 422 | `INVALID_REQUEST` | 그룹 DM에서 발신함 |

**참고**

- 상대에게 WebSocket `call.incoming`을 보낸다.
- 발신을 취소하거나 통화를 끝낼 때는 `DELETE /rooms/{room_id}/participants/me`를 쓴다.

### POST /calls/{room_id}/accept

1:1 통화 수락. 인증: 수신자

**성공**

- `201` 수신자 입장

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `consents` | `Consents` | O | 동의 항목 | 명세 |
| `consents.ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `consents.voice_sample` | boolean | O | 목소리 샘플 사용 동의. 값은 필수이며 `false`면 기본 음성으로 입장 | 명세 |
| `consents.transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |
| `voice_sample_id` | string | X | 등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용 | 명세 |

```json
{
  "speak_lang": "en",
  "listen_lang": "en",
  "consents": {
    "ai_processing": true,
    "voice_sample": true,
    "transcript": true
  },
  "voice_sample_id": "vs_456"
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
| 410 | `CALL_ENDED` | 발신자가 끊었거나 응답 시간이 지남 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |
| 422 | `VOICE_SAMPLE_INVALID` | 샘플 사용에 동의했지만 `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안) |

**참고**

- 발신자에게 WebSocket `call.accepted`를 보낸다.

### POST /calls/{room_id}/decline

1:1 통화 거절. 인증: 수신자

**성공**

- `204` 거절 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 410 | `CALL_ENDED` | 이미 끝난 통화 |

**참고**

- 요청 본문은 없다. 발신자에게 WebSocket `call.ended`(`reason: declined`)를 보낸다.
