# 일반 기능 19개에서 주고받는 데이터

[담당자별 19개 연결과 실패 처리](../../agreements/general.md)에서 **필드**를 누르면 바로 해당 요청으로 이동합니다. 이미 동작하는 경로와 개발할 경로를 구분하려면 [연동표](../../api-integration.md)를 확인합니다.

| 연결을 찾는 곳 | 어떤 값을 확인할 수 있나 |
|---|---|
| [채팅과 파일](chat.md) | [04 DM](chat.md#p04) · [05 첨부](chat.md#p05) · [09 프로필](chat.md#p09) · [12 메시지](chat.md#p12) · [13 번역](chat.md#p13) |
| [입장과 복귀](room.md) | [01 입장](room.md#p01) · [02 복귀](room.md#p02) · [03 동의](room.md#p03) · [06 토큰](room.md#p06) · [07 통화 종료](room.md#p07) · [11 초대](room.md#p11) · [15 소켓 인증](room.md#p15) |
| [채널·통화·제재](channel.md) | [08 개인 통화](channel.md#p08) · [10 감사](channel.md#p10) · [17 채널 접근](channel.md#p17) |
| [통화 설정·개인 명령](commands.md) | [14 개인 명령](commands.md#p14) · [16 설정](commands.md#p16) · [18 코드·용어](commands.md#p18) · [19 비공개 입력](commands.md#p19) · [E07 공유 상태](commands.md#state) |

<a id="mock"></a>

## 영민의 파일 API보다 소희의 채팅 개발이 빠를 때

**담당자는 실제 값을 발급하거나 확인하는 사람입니다. 개발 순서는 자유입니다.** 소희는 웹 테스트에서는 아래 JSON으로 파일 API를 대신하고, 서버 테스트에서는 [첨부 확인 함수](chat.md#p05)를 대체합니다. 영민은 같은 파일을 예상 응답으로 사용합니다.

| 단계 | 먼저 만드는 사람이 쓸 예시 | 두 사람이 확인할 결과 |
|---|---|---|
| 1. 영민의 R089를 대신하기 | [발급](../../../contracts/examples/file-issued.json) | 웹이 받은 `file_id`는 문자열 `"f_1"` |
| 2. 업로드 상태 선택 | [검사 중](../../../contracts/examples/file-pending.json) 또는 [준비됨](../../../contracts/examples/file-ready.json) | `pending`은 첨부 보류. `ready`일 때만 전송. 테스트에서는 실제 PUT도 대체 |
| 3. 소희의 R080 만들기 | [전송 요청](../../../contracts/examples/message-with-file.request.json) | `file_ids`는 `["f_1"]`. 주소와 파일 바이트는 제외 |
| 4. 웹에 표시하기 | [W12 이벤트](../../../contracts/examples/message.created.json) | 성공 응답 본문은 이벤트의 `data.message`와 같은 구조. `message_id`로 한 건만 표시 |

저장소 루트에서 다음 명령으로 파일 예시만 검증할 수 있습니다.

```sh
node --test --test-name-pattern='05' docs/agreements/general.test.mjs
```

영민의 구현이 준비되면 테스트에서 대체하던 파일 호출을 실제 호출로 연결합니다. 새로 발급된 ID가 전송과 수신까지 이어지는지 확인합니다. 권한과 크기 검사는 서버에서 다시 합니다. Mock의 ID와 주소는 운영 요청에 넣지 않습니다.

## 값이 어디서 와서 어디에 쓰이나

| 원본 | 처음 정하는 쪽 | 그대로 받거나 이름을 바꿔 전달하는 곳 |
|---|---|---|
| `user_id` | 지호의 회원 시스템 | DM의 `user_ids[]`, 작성자의 `author.user_id`. 요청자 본인은 서버가 세션에서 확인 |
| `channel_id` | 서버 채널은 상철, DM은 지호 | 소희의 메시지 경로, 상철의 번역·채널 입장 경로, 지호의 1:1 발신 경로 |
| `room_id` · `participant_id` | 영민의 방 참여 처리 | 지호의 토큰 및 LiveKit, 소희의 소켓 인증. 회원 ID나 닉네임을 대신 쓰지 않음 |
| `file_id` | 영민의 일반 파일 | 소희의 `file_ids[]`, 지호의 `avatar_file_id`. `voice_sample_id`와 구분 |
| `client_message_id` → `message_id` | 웹이 전송 ID, 소희의 서버가 저장 ID 발급 | 전송 ID로 재시도, 저장 ID로 응답·목록·알림 중복 제거 및 번역 |
| `session_version` | 영민의 방 참여 처리 | 소희가 `expected_session_version`으로 전달. `version`, `glossary_version`과 별개 |
| `event_id` → `command_id` | 지호의 워커가 전달 ID, 상철의 서버가 명령 ID 발급 | 전달 ID로 요청 중복 제거, 명령 ID로 승인과 실행 결과 연결 |

## 필드표 읽는 방법

- **필수**는 키를 항상 보냅니다. **선택**은 생략할 수 있습니다. **조건**은 마지막 열에 적힌 경우에만 필수입니다. 타입에 `또는 null`이 있어야 `null`을 보낼 수 있습니다. `false`, `0`, `[]`도 값입니다. 예시로 쓴 값이 자동으로 채워지지는 않습니다.
- `string`은 문자열, `integer`는 정수, `boolean`은 참·거짓입니다. 링크가 걸린 타입은 해당 표의 객체, `[]`는 배열입니다. 언어는 `ko`, `en`, `ja`, `zh`입니다. 번역 사전은 `{"en":"example"}`처럼 언어 코드와 문자열을 짝지은 객체입니다. 시각은 UTC ISO 8601로 보냅니다.
- **값을 만드는 쪽**은 해당 값의 원본을 제공하거나 사용자 입력을 받아 저장하는 쪽입니다. 다른 담당자가 요청 본문을 조립해도 이미 받은 ID를 다시 발급하지 않습니다. 같은 동작을 재시도할 때만 같은 요청 ID를 유지합니다.
- 경로의 `{…}` 자리는 모두 필수 문자열입니다. 본문에 같은 키를 또 넣지 않습니다. 브라우저 REST는 `/api/v1`을 앞에 붙입니다. 내부 HTTP와 소켓은 표에 적힌 경로를 그대로 사용합니다. JSON은 `snake_case`, 파일 PUT은 바이트, 204는 본문 없음입니다.
- 회원은 세션 쿠키, 방 참여자는 방 API에 `Authorization: Bearer {room_token}`을 씁니다. [방 소켓](room.md#p15)은 첫 메시지로 인증합니다. `/ws/me`는 회원 세션을 사용합니다. 토큰·서명 URL은 공용 알림으로 보내지 않습니다.
- 현재 서비스의 API 형식과 [확정된 결정](../../decisions/README.md)을 유지합니다. 미구현 경로는 이 표의 값으로 먼저 개발합니다. 내부 Mock으로 표시한 항목은 두 담당자가 연결을 시험할 범위에만 적용합니다.

<a id="error"></a>

### REST 오류 본문과 방 인증 오류의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `code` | string | 필수 | 서버 | 각 기능은 [오류 코드](../overview.md)로 분기. 문구로 분기하지 않음 |
| `message` | string | 필수 | 서버 | 사용자에게 표시할 설명 |

<a id="frame"></a>

### 소켓 프레임

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `type` | string | 필수 | 발신자 | 표에 적힌 이벤트 이름과 정확히 일치 |
| `data` | object | 필수 | 발신자 | 해당 이벤트의 필드표를 적용. 받는 사람은 소켓별 권한 범위를 지킴 |

[공통 JSON 예시](../../../contracts/README.md) · [기존 P0 명세](../p0/README.md) · [전체 예시 검사](../../agreements/general.md#check)
