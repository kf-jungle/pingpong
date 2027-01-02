# 주고받는 형식 예시

API 서버, 웹, 워커가 주고받는 JSON 예시를 둔다. 형식의 기준은 [`docs/api/`](../docs/api/README.md)의 API 명세다.

- 파일 하나에 예시 하나를 둔다. 이벤트는 `participant.joined.json`처럼 `type`을 이름으로 쓴다.
- 게임과 기본 용어 조회 응답, 저장한 용어집의 요청·응답 예시는 `glossary/`에 둔다.
- 친구 요청·응답, 자동 수락과 파티 초대 요청, 차단 목록 예시는 [friend/](friend/)에 둔다.
- 개인·그룹 DM을 만들고 조회하거나 그룹의 이름·참여자를 바꾸는 예시는 [dm/](dm/)에 둔다.
- 방 초안과 초대 문구의 요청·응답 예시는 `agent/`에 둔다.
- 서버, 카테고리, 채널의 요청·응답 예시는 `server/`에 둔다.
- 워커 안의 통역 단계(음성 인식, 번역 등)가 주고받는 예시는 `stages/`에 둔다.
- 워커가 API 서버의 내부 API로 보내는 예시는 `internal/`에 둔다. 음성 명령은 요청과 응답을 함께 둔다.
- 워커가 읽는 Redis 상태와 알림 예시는 `redis/`에 둔다.
- 보내는 쪽과 받는 쪽 테스트가 같은 파일을 읽는다. 한쪽만 바뀌면 테스트가 실패한다.
- 옆 단계가 아직 없으면 이 파일을 가짜 응답으로 쓴다.
- 실제 대화나 비밀값을 넣지 않는다.

`examples/speech.*.json`은 [실시간 자막 v1](../docs/api/ai-interface.md#caption-v1)의 워커·웹·앱 공통 예시다.

[1:1 DM 일반 글](websocket/direct-message.created.json)과 초대는 `data.channel_type`이 `direct`인 W12를 발신자와 상대에게 보낸다. [그룹 DM 글](websocket/group-message.created.json)은 `group`이며 모든 참여자에게 보낸다. [그룹 변경](websocket/dm.updated.json)은 이름이나 참여자가 바뀐 대화의 ID만 알린다.

[DM 파티 초대](websocket/room-invite.created.json)는 W12로 보내는 `ROOM_INVITE` 메시지다. [연동 기준](../docs/api/general/chat.md#room-invite)에 따라 초대 코드를 제외하고 저장 당시 상태만 담는다.

[새 멤버 환영 글](websocket/member-joined.created.json)은 W12로 보내는 `MEMBER_JOINED` 메시지다. [기준](../docs/api/general/chat.md#member-joined)

[채널 메시지](websocket/message.created.json)와 [개인 멘션](websocket/mention.created.json)은 같은 글의 두 이벤트다. [알림 설정](account/notification-settings.response.json)에서 최신 순번을 얻어 [누락 조회](chat/recovery.response.json)와 비교한다. 테스트 전용 계정과 문장을 사용한다.

[메시지 번역 요청](chat/translations.request.json)과 [응답](chat/translations.response.json)은 네 가지 `status`를 한 건씩 담는다. [뜻과 다시 요청하는 기준](../docs/api/p0/glossary-server-translation.md#메시지-번역)

[신고 접수 R116](../docs/api/rest.md#report-create)의 [계정](report/user.request.json) · [채팅 작성자](report/author.request.json) · [음성방 참여자](report/voice-participant.request.json) · [음성방 회원](report/voice.request.json) · [서버](report/server.request.json) · [메시지](report/message.request.json) 요청은 [201 응답](report/create.response.json) 형식을 쓴다. 신고 창을 연 회원 ID는 `expected_user_id`로 보낸다. 서버는 세션의 회원과 다르면 403으로 거절한다. 신고자 지정 필드(`reporter_id`), 메시지 원문과 작성자는 요청에 넣지 않는다. 중복이면 [409 응답](error.report_duplicate.json)을 보낸다.

## REST 공통 응답

실패하면 모든 API가 `code`와 `message`만 담아 응답한다. 화면은 `code`로 분기한다. 전체 코드는 `backend`의 `ErrorCode`에 있다.

`error.*.json`은 `ErrorCode`로 자동 생성하므로 직접 고치지 않는다. `ErrorCode`를 고친 뒤 `backend`에서 테스트를 실행하고, 바뀐 파일을 함께 커밋한다. 자주 쓰는 것만 아래에 적는다.

| 파일 | HTTP | 경우 |
|---|---|---|
| [member/list.response.json](member/list.response.json) | 200 | [R072 서버 멤버 목록](../docs/api/rest.md#member-admin). R077·R078 관리자 및 역할 부여·회수는 요청·응답 본문 없이 성공 시 204 |
| [타임아웃](member/timeout.request.json) · [해제](member/clear-timeout.request.json) · [강퇴](member/kick.request.json) · [차단](member/ban.request.json) · [차단 해제](member/unban.request.json) · [탈퇴](member/leave.request.json) | 204 | [R122~124·R126~127·R148](../docs/api/rest.md#상시-서버-제재--pp-120) 요청. 실행자 대조와 중복 방지용 ID를 포함한다. |
| [차단 목록](member/bans.response.json) | 200 | R125 대상별 차단 시각과 해제 가능 여부 |
| [member/roles.response.json](member/roles.response.json) | 200 | [R073 서버별 역할 목록](../docs/api/rest.md#custom-roles) |
| [member/role.create.request.json](member/role.create.request.json) · [member/role.update.request.json](member/role.update.request.json) | 201 · 200 | R074 생성과 R075 순서 변경 요청. 응답은 R073의 역할 한 건이다. R076 삭제는 본문 없이 204 |
| `room.entry.response.json` | 201 | 방 입장 성공. 이후 `/rooms/{room_id}` API에 `Authorization: Bearer <room_token>`을 보낸다 |
| `account/email-code.request.json`<br>`account/email-code.response.json` | 202 | 인증번호를 받는 `POST /auth/email/code`. 비밀번호 찾기는 `purpose`만 다르다 |
| `account/email-verify.request.json` | - | 가입용 인증번호를 확인하는 `POST /auth/email/verify` 요청. 맞으면 본문 없이 204 |
| `account/signup-pending.response.json` | 200 | 이메일로 가입하는 중의 `GET /auth/google/signup` 응답 |
| `account/google-signup.request.json` | - | Google 인증 뒤 가입을 마치는 `POST /auth/google/signup` 요청 |
| `account/email-signup.request.json` | - | 이메일을 확인한 뒤 가입을 마치는 `POST /auth/signup` 요청 |
| `account/password-login.request.json` | - | 이메일과 비밀번호로 로그인하는 `POST /auth/password/login` 요청 |
| `account/password-reset.request.json` | - | 인증번호로 새 비밀번호를 정하는 `POST /auth/password/reset` 요청. 성공하면 본문 없이 204 |
| `account/me.response.json` | 200, 201 | 내 정보. `GET /me`, `PATCH /me`, 가입 완료, 이메일 로그인이 같은 형식으로 응답한다. 본인에게만 보낸다 |
| `error.invalid_request.json` | 422 | 필수 값 누락, 형식 오류 |
| `error.login_required.json` | 401 | 로그인 세션이 없거나 만료됨 |
| `error.room_token_invalid.json` | 401 | `/rooms/{room_id}` API에 보낸 `room_token`이 없거나 유효하지 않음. 화면은 로그인이 아니라 초대 코드 재입장으로 보낸다 |
| `error.forbidden.json` | 403 | 다른 방의 `room_token`, 권한 없음, 다른 사이트에서 보낸 쓰기 요청 |
| `error.in_room_on_other_device.json` | 409 | 회원이 다른 기기에서 방에 참여 중. 화면은 다시 조회하지 않고 안내한다 |
| `error.not_found.json` | 404 | 대상이나 경로가 없음 |
| `error.internal_error.json` | 500 | 서버 내부 오류 |

통역 단계별 형식은 여기에 다시 적지 않는다. STT와 번역은 [`docs/api/stt-translation.md`](../docs/api/stt-translation.md)를 본다.
