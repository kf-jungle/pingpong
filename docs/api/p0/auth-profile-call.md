# P0 요청·응답: 로그인·내 정보·통화 (지호, 20개)

> 팀 노션 문서(2026-12-24 16:53 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 20개다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| GET | `/auth/google` | Google 로그인 시작 | 302 | 없음 |
| GET | `/auth/google/callback` | Google 로그인 결과 처리. 처음 온 사람은 가입 화면으로 이동 | 302 | 없음 |
| GET | `/auth/google/signup` | 가입 대기 중인 이메일 조회 | 200 | 있음 |
| POST | `/auth/google/signup` | Google 가입 완료 | 201 | 있음 |
| POST | `/auth/email/code` | 인증번호 이메일 발송 | 202 | 있음 |
| POST | `/auth/email/verify` | 가입용 인증번호 확인과 가입 대기 시작 | 204 | 없음 |
| POST | `/auth/signup` | 이메일 가입 완료 | 201 | 있음 |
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
| `email` | string | O | Google 또는 인증번호로 확인한 이메일. 가입 화면에 보여 주며 바꿀 수 없다 | 현재 구현 |
| `password_required` | boolean | O | 이메일로 가입하는 중이면 `true`. 비밀번호를 받아 `POST /auth/signup`으로 마친다. `false`면 `POST /auth/google/signup`으로 마친다 | 현재 구현 |

[이메일로 가입하는 중의 공용 예시](../../../contracts/account/signup-pending.response.json). 아래는 Google로 가입하는 중의 응답이다.

```json
{
  "signup_id": "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58",
  "email": "user@example.com",
  "password_required": false
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 가입 대기가 없거나 30분이 지남. Google 로그인이나 이메일 인증부터 다시 한다 |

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
| `auto_voice` | boolean | X | [통화 중 목소리 자동 등록과 계정 저장](../voice-sample.md#가입-및-입장-시-선택)에 동의하면 true, 생략하면 꺼짐 | 현재 구현 |
| `notice_version` | string | O | 가입 안내 버전. 지금은 `account-v6` | 현재 구현 |

[공용 예시](../../../contracts/account/google-signup.request.json)

```json
{
  "signup_id": "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58",
  "nickname": "민수",
  "speak_lang": "ko",
  "listen_lang": "ko",
  "terms_accepted": true,
  "ai_processing": true,
  "notice_version": "account-v6"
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
| 401 | `LOGIN_FAILED` | 가입 대기가 없거나 30분이 지났거나 `signup_id`가 지금의 가입 대기와 다름. 이메일로 시작한 가입도 여기서는 마칠 수 없다. Google 로그인부터 다시 한다 |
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

- `202` 발송 요청 접수. 메일은 응답한 뒤 따로 보내므로 메일 발송에 실패해도 `202`다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 인증번호를 받을 이메일. 영문 주소만 받고 소문자로 바꿔 쓴다 | 현재 구현 |
| `purpose` | string | O | `signup`(가입), `password_reset`(비밀번호 찾기) | 현재 구현 |

[공용 예시](../../../contracts/account/email-code.request.json)

```json
{
  "email": "user@example.com",
  "purpose": "signup"
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `expires_at` | string(UTC 시각) | O | 인증번호 만료 시각. 요청한 때부터 10분 | 현재 구현 |

[공용 예시](../../../contracts/account/email-code.response.json)

```json
{
  "expires_at": "2026-12-30T12:10:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 이메일 형식이 잘못됨 |
| 429 | `TOO_MANY_REQUESTS` | 1분 안에 다시 요청했거나 하루 한도를 넘음. 보낼 메일이 너무 많이 밀림 |
| 500 | `INTERNAL_ERROR` | 서버에 보내는 주소(`MAIL_FROM`)가 없음 |

**참고**

- 가입 여부와 관계없이 같은 응답을 보낸다. 다른 사람의 가입 여부를 알아낼 수 없게 하기 위해서다. 차이는 메일에만 있다.

| 용도 | 이메일의 상태 | 받는 메일 |
|---|---|---|
| `signup` | 가입하지 않음 | 인증번호 |
| `signup` | 이미 가입함 | 가입한 방법으로 로그인하라는 안내. 번호는 없다 |
| `password_reset` | 비밀번호가 있음 | 인증번호 |
| `password_reset` | Google로만 가입함 | Google로 로그인하라는 안내. 번호는 없다 |
| `password_reset` | 가입하지 않음 | 보내지 않음 |

- 번호는 숫자 6자리 문자열이고 한 번만 쓸 수 있다. 다섯 번 틀리거나 같은 브라우저에서 같은 용도로 새로 받으면 이전 번호는 쓸 수 없다.
- 번호는 요청한 브라우저에서만 쓸 수 있다. 이 응답의 `Set-Cookie`로 받은 세션 쿠키를 함께 보내야 한다. 다른 사람이 틀린 번호를 보내 주인의 번호를 없애지 못하게 하기 위해서다.
- 하루 한도는 IP마다 100번, 같은 IP의 같은 이메일 5번, 이메일마다 30번이다.

### POST /auth/email/verify

가입용 인증번호 확인과 가입 대기 시작. 인증: Public

**성공**

- `204` 확인 완료. 이 브라우저의 세션에 30분 동안 가입 대기가 생긴다. 아직 회원이 아니다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 인증번호를 받은 이메일 | 현재 구현 |
| `code` | string | O | 이메일로 받은 인증번호. 앞자리 0을 유지하는 문자열 | 현재 구현 |

[공용 예시](../../../contracts/account/email-verify.request.json)

```json
{
  "email": "user@example.com",
  "code": "<인증번호>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 409 | `LEAVE_ROOM_FIRST` | 이 브라우저가 방에 참여 중. 인증번호는 그대로 남는다 |
| 422 | `CODE_INVALID` | 인증번호가 다르거나 만료됐거나 이미 썼거나, 다른 브라우저에서 요청한 번호 |
| 422 | `INVALID_REQUEST` | 이메일 형식이 잘못됨 |

**참고**

- 이어서 [가입 대기 조회](#get-authgooglesignup)로 `signup_id`를 받고 `POST /auth/signup`으로 마친다. Google 가입과 같은 순서다.
- 응답을 받지 못했다면 번호를 새로 받는다. 확인에 성공하면 세션이 바뀌므로 새 쿠키를 받지 못한 브라우저는 이어서 가입할 수 없다.

### POST /auth/signup

이메일 가입 완료. 인증: 가입 대기 세션

**성공**

- `201` 계정 생성과 로그인 완료. `Set-Cookie`로 세션 교체

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `signup_id` | string | O | 가입 대기 조회에서 받은 ID | 현재 구현 |
| `password` | string | O | 비밀번호. [비밀번호 규칙](#비밀번호-규칙) | 현재 구현 |
| `nickname` | string | O | 앞뒤 공백을 뺀 1~20자. 식별번호는 서버가 정함 | 현재 구현 |
| `speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `listen_lang` | string | O | 수신 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `terms_accepted` | boolean | O | 이용약관 동의. 반드시 `true` | 현재 구현 |
| `ai_processing` | boolean | O | 음성 사용 및 AI 통역 처리 동의. 반드시 `true` | 현재 구현 |
| `auto_voice` | boolean | X | [통화 중 목소리 자동 등록과 계정 저장](../voice-sample.md#가입-및-입장-시-선택)에 동의하면 true, 생략하면 꺼짐 | 현재 구현 |
| `notice_version` | string | O | 가입 안내 버전. 지금은 `account-email-v5` | 현재 구현 |

[공용 예시](../../../contracts/account/email-signup.request.json)

```json
{
  "signup_id": "3f2b8c1e-5d47-4a90-9c36-7e1f0a2b4d58",
  "password": "<비밀번호>",
  "nickname": "민수",
  "speak_lang": "ko",
  "listen_lang": "ko",
  "terms_accepted": true,
  "ai_processing": true,
  "notice_version": "account-email-v5"
}
```

**응답**

[`MyProfile`](README.md#myprofile) 객체를 반환한다. `has_password`는 `true`다.

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 가입 대기가 없거나 30분이 지났거나 `signup_id`가 다름. Google로 시작한 가입도 여기서는 마칠 수 없다. 이메일 인증부터 다시 한다 |
| 409 | `EMAIL_TAKEN` | 가입하는 사이 같은 이메일의 다른 계정이 생김 |
| 409 | `LEAVE_ROOM_FIRST` | 이 브라우저가 방에 참여 중 |
| 409 | `NICKNAME_TAKEN` | 그 닉네임의 번호 1만 개가 거의 차서 빈 번호를 찾지 못함 |
| 422 | `CONSENT_REQUIRED` | `terms_accepted` 또는 `ai_processing`이 `false` |
| 422 | `PASSWORD_NOT_ALLOWED` | [비밀번호 규칙](#비밀번호-규칙)에 맞지 않음. 가입 대기는 그대로라 비밀번호만 고쳐 다시 보낸다 |
| 422 | `INVALID_REQUEST` | 닉네임 길이, 언어, 안내 버전 등 형식 오류 |
| 429 | `TOO_MANY_REQUESTS` | 비밀번호 처리가 몰려 3초 안에 시작하지 못함 |

<a id="비밀번호-규칙"></a>

**비밀번호 규칙**

- 10~64자. 이모지도 한 글자로 센다. 앞뒤 공백도 비밀번호에 포함한다.
- 숫자, 대문자, 기호를 꼭 넣지 않아도 된다.
- 서로 다른 글자가 4개보다 적거나, 흔히 쓰는 비밀번호이거나, 이메일과 같으면 거절한다.

### POST /auth/password/login

이메일·비밀번호 로그인. 인증: Public

**성공**

- `200` 로그인 성공. `Set-Cookie`로 세션 교체

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 가입한 이메일. 대소문자를 구분하지 않는다 | 현재 구현 |
| `password` | string | O | 비밀번호 | 현재 구현 |

[공용 예시](../../../contracts/account/password-login.request.json)

```json
{
  "email": "user@example.com",
  "password": "<비밀번호>"
}
```

**응답**

[`MyProfile`](README.md#myprofile) 객체를 반환한다.

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 이메일 또는 비밀번호가 다름. 어느 쪽이 틀렸는지, 가입한 이메일인지 알리지 않는다 |
| 403 | `PASSWORD_RESET_REQUIRED` | 이 이메일로 연속 5번 틀림. 비밀번호를 새로 정할 때까지 맞는 비밀번호도 거절한다 |
| 409 | `LEAVE_ROOM_FIRST` | 이 브라우저가 방에 참여 중. 틀린 횟수에 넣지 않는다 |
| 422 | `INVALID_REQUEST` | 이메일 형식이 잘못됨 |
| 429 | `TOO_MANY_REQUESTS` | 한 IP에서 1시간에 100번 틀렸거나, 비밀번호 처리가 몰림 |

**참고**

- 틀린 횟수는 이메일마다 센다. 로그인과 `PUT /me/password`를 합쳐 세고, 맞으면 0으로 돌아간다. 가입하지 않은 이메일도 똑같이 세고 같은 응답을 준다.
- 잠겨도 이미 로그인한 기기와 Google 로그인은 그대로 쓸 수 있다.

### POST /auth/password/reset

인증번호로 새 비밀번호 설정. 인증: Public

**성공**

- `204` 설정 완료. 응답 본문 없음. 자동으로 로그인하지 않는다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `email` | string | O | 가입한 이메일 | 현재 구현 |
| `code` | string | O | `purpose`가 `password_reset`인 인증번호 | 현재 구현 |
| `new_password` | string | O | 새 비밀번호. [비밀번호 규칙](#비밀번호-규칙) | 현재 구현 |

[공용 예시](../../../contracts/account/password-reset.request.json)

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
| 422 | `CODE_INVALID` | 인증번호가 다르거나 만료됐거나 이미 썼거나, 다른 브라우저에서 요청한 번호 |
| 422 | `PASSWORD_NOT_ALLOWED` | [비밀번호 규칙](#비밀번호-규칙)에 맞지 않음. 인증번호는 그대로라 비밀번호만 고쳐 다시 보낸다 |
| 422 | `INVALID_REQUEST` | 이메일 형식이 잘못됨 |
| 429 | `TOO_MANY_REQUESTS` | 비밀번호 처리가 몰림. 인증번호는 그대로 남는다 |

**참고**

- 모든 기기에서 로그아웃하고 회원으로 참여 중인 방에서 내보낸다. 로그인 잠금도 풀린다.
- 비밀번호가 바뀌었다는 메일을 보낸다.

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
  "ai_processing": true,
  "status": "online",
  "bio": null,
  "status_message": null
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

닉네임, 소개, 마지막 언어, AI 처리 동의, 활동 상태 수정. 인증: User

**성공**

- `200` 수정한 내 정보 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | X | 새 닉네임. 앞뒤 공백을 뺀 1~20자. 식별번호는 그대로 | 현재 구현 |
| `speak_lang` | string | X | 발화 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `listen_lang` | string | X | 수신 언어. `ko`, `en`, `ja`, `zh` | 현재 구현 |
| `expected_user_id` | string | X | 화면에 보이는 회원 ID. 웹은 방 입장 동의, 활동 상태, 자기소개, 상태 메시지를 바꿀 때 보낸다. 현재 로그인한 회원과 다르면 변경을 모두 거부한다 | 현재 구현 |
| `ai_processing` | boolean | X | AI 음성 처리 동의. `false`면 모든 기기의 참여 중인 방에서 퇴장시킨 뒤 응답. 퇴장에 실패하면 동의도 바꾸지 않는다 | 현재 구현 |
| `notice_version` | string | X | 동의할 때 본 안내의 버전. `ai_processing`이 `true`면 필수이며 지금은 `account-v6`만 받는다 | 현재 구현 |
| `avatar_file_id` | string 또는 null | X | `POST /files`로 올린 이미지의 `file_id`. `null`이면 사진 삭제. 아직 지원하지 않아 보내면 422 | 제안 |
| `status` | string | X | 활동 상태. `online`(온라인), `away`(자리 비움), `in_game`(게임 중), `dnd`(방해 금지), `offline`(오프라인). `offline`이면 접속해 있어도 오프라인으로 보인다. `dnd`면 웹이 알림 팝업과 소리를 내지 않는다 | 현재 구현 |
| `bio` | string | X | 기본 자기소개. 앞뒤 공백을 뺀 190자 이하, 줄바꿈 허용. 빈 문자열이면 지운다 | 현재 구현 |
| `status_message` | string | X | 상태 메시지. 앞뒤 공백을 뺀 60자 이하 한 줄. 빈 문자열이면 지운다 | 현재 구현 |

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
  "ai_processing": true,
  "status": "online",
  "bio": null,
  "status_message": null
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |
| 403 | `FORBIDDEN` | `expected_user_id`와 로그인한 회원이 다름 |
| 409 | `NICKNAME_TAKEN` | 새 닉네임과 내 식별번호의 조합을 이미 쓰고 있음 |
| 422 | `INVALID_REQUEST` | 닉네임·자기소개·상태 메시지 규칙 위반, 지원하지 않는 언어, 지금 안내의 버전 없이 AI 처리에 동의함, 목록에 없는 `status`, `avatar_file_id`를 보냄 |

**참고**

- 바꿀 필드만 보낸다. 생략과 `null`은 그대로 둔다는 뜻이다.
- 언어를 바꿔도 이미 들어간 방의 언어는 그대로다. 다음 입장 화면의 처음 값으로 쓴다.
- 보이는 활동 상태가 바뀌면 접속 중인 친구, 같은 서버 멤버, 본인의 모든 기기에 WebSocket `presence.updated`를 보낸다.

### GET /users/{user_id}

다른 회원의 프로필 조회. 인증: User

**쿼리**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `server_id` | string | X | 보내면 그 서버의 닉네임과 자기소개를 반환한다. 생략하면 기본 프로필이다 | 현재 구현 |

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `user_id` | string | O | 사용자 ID | 현재 구현 |
| `nickname` | string | O | 보이는 이름. 서버별 닉네임이 없으면 기본 닉네임 | 현재 구현 |
| `account_nickname` | string | O | 기본 닉네임. 서버 닉네임은 겹칠 수 있으므로 `tag`와 함께 보여 준다 | 현재 구현 |
| `tag` | string | O | 식별번호 4자리 | 현재 구현 |
| `avatar_url` | string 또는 null | O | 프로필 사진 주소. 지금은 항상 `null` | 현재 구현 |
| `bio` | string 또는 null | O | 자기소개. 정하지 않았거나 한쪽이라도 차단한 사이면 `null` | 현재 구현 |
| `status_message` | string 또는 null | O | 상태 메시지. 정하지 않았거나 한쪽이라도 차단한 사이면 `null` | 현재 구현 |

[공용 예시](../../../contracts/profile/user.response.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 게스트임 |
| 403 | `FORBIDDEN` | 요청자가 `server_id`의 멤버가 아님 |
| 404 | `USER_NOT_FOUND` | 없는 회원이거나 볼 수 없는 회원. 둘을 구분해 알리지 않는다 |

**참고**

- 본인, 같은 서버, 친구, 대기 중인 친구 요청, 같은 DM 중 하나라도 해당해야 볼 수 있다.
- 상대가 `server_id`의 서버에 없어도 다른 관계가 있으면 기본 프로필을 반환한다.
- 이메일, 언어, 동의, 로그인 정보, 참여 중인 방은 보내지 않는다.

### GET /servers/{server_id}/members/me

이 서버에서 직접 정한 내 프로필 조회. 인증: Member

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `server_id` | string | O | 서버 ID | 현재 구현 |
| `nickname` | string 또는 null | O | 서버 닉네임. `null`이면 기본 닉네임이 보인다 | 현재 구현 |
| `bio` | string 또는 null | O | 서버 자기소개. `null`이면 기본 자기소개가 보인다 | 현재 구현 |

[공용 예시](../../../contracts/profile/server.response.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |
| 403 | `FORBIDDEN` | 서버 멤버가 아님 |

### PATCH /servers/{server_id}/members/me

이 서버의 내 닉네임과 자기소개 수정. 인증: Member

**성공**

- `200` 수정한 서버별 프로필 반환. 형식은 위 조회와 같다

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `nickname` | string | X | 앞뒤 공백을 뺀 20자 이하. 빈 문자열이면 지우고 기본 닉네임을 쓴다. 다른 멤버와 겹쳐도 된다 | 현재 구현 |
| `bio` | string | X | 앞뒤 공백을 뺀 190자 이하, 줄바꿈 허용. 빈 문자열이면 지우고 기본 자기소개를 쓴다 | 현재 구현 |
| `expected_user_id` | string | X | 화면에 보이는 회원 ID. 웹은 항상 보낸다. 현재 로그인한 회원과 다르면 저장하지 않는다 | 현재 구현 |

[공용 예시](../../../contracts/profile/server.request.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 세션이 만료됨 |
| 403 | `FORBIDDEN` | 서버 멤버가 아니거나 `expected_user_id`와 로그인한 회원이 다름 |
| 422 | `INVALID_REQUEST` | 길이나 문자 규칙 위반 |

**참고**

- 바꿀 필드만 보낸다. 생략과 `null`은 그대로 둔다는 뜻이다.
- 기본 프로필과 다른 서버의 프로필은 바뀌지 않는다.
- 저장한 뒤의 새 메시지와 알림부터 새 이름을 쓴다. 참여 중인 음성 채널의 이름은 다음 입장부터 바뀐다.
- 서버를 탈퇴하면 지워지고 다시 가입해도 돌아오지 않는다.

### PUT /me/password

비밀번호 변경. 인증: User

**성공**

- `204` 변경 완료. 응답 본문 없음

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `current_password` | string | X | 현재 비밀번호. `has_password`가 `true`면 필수 | 현재 구현 |
| `new_password` | string | O | 새 비밀번호. [비밀번호 규칙](#비밀번호-규칙) | 현재 구현 |

```json
{
  "current_password": "<현재 비밀번호>",
  "new_password": "<새 비밀번호>"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `LOGIN_FAILED` | 현재 비밀번호가 다름. 로그인은 그대로다 |
| 401 | `LOGIN_REQUIRED` | 로그인하지 않았거나 다른 기기에서 비밀번호를 바꿔 로그아웃됨 |
| 403 | `PASSWORD_RESET_REQUIRED` | 로그인과 합쳐 연속 5번 틀림. 비밀번호 찾기로 새로 정해야 한다 |
| 422 | `PASSWORD_NOT_ALLOWED` | 새 비밀번호가 [비밀번호 규칙](#비밀번호-규칙)에 맞지 않음 |
| 422 | `INVALID_REQUEST` | `has_password`가 `true`인데 현재 비밀번호를 보내지 않음 |
| 429 | `TOO_MANY_REQUESTS` | 한 IP에서 1시간에 100번 틀렸거나, 비밀번호 처리가 몰림 |

**참고**

- Google로만 가입한 사용자는 `has_password`가 `false`이므로 현재 비밀번호 없이 처음 설정한다. 그 뒤에는 이메일로도 로그인할 수 있다.
- 바꾼 기기는 로그인과 참여 중인 방을 유지한다. 다른 기기는 로그아웃하고 방에서 내보낸다.
- 비밀번호가 바뀌었다는 메일을 보낸다.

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
