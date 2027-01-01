# API 문서

**API 명세의 기준은 이 폴더다.** 2026-12-24 21:10에 팀 노션에서 옮겼고, 노션의 API 문서는 더 고치지 않는다. 둘이 다르면 이 폴더를 따른다.

[일반 기능 19개에서 누가 어떤 필드를 주고받는지 확인한다.](general/README.md)

아직 팀 검토 전인 항목이 많다. 구현하면서 정한 내용은 담당자가 이 폴더에 반영한다.

## Google 로그인과 내 정보 (2026-12-30, PP-33)

[로그인·가입·로그아웃](p0/auth-profile-call.md#로그인)과 [내 정보](p0/auth-profile-call.md#내-정보)를 구현에 맞췄다. 예시는 [가입 요청](../../contracts/account/google-signup.request.json)과 [내 정보 응답](../../contracts/account/me.response.json)이다. 선택 이유와 남은 질문은 [설계 기록](../features/login/design.md)에 있다.

**기존 화면이 바꿀 점**　회원이 다른 기기에서 방에 참여 중일 때 방 조회, 복귀, 생성, 초대 입장이 403 `FORBIDDEN` 대신 409 `IN_ROOM_ON_OTHER_DEVICE`를 반환한다. 게스트의 응답은 그대로다. 내 정보에서 `status`가 빠지고 이메일, 마지막 언어, AI 처리 동의가 추가됐다.

## 임시방 복귀 (2026-12-28, PP-24)

[방 조회와 복귀 API](p0/room-friend-dm-file.md#임시방-복귀)는 기존 세션 쿠키를 사용한다. 방 입장 요청의 응답만 잃은 경우에는 아래 `request_id` 재시도를 먼저 사용한다. 통화만 끊으면 자리를 유지하고 방에서 나갈 때만 퇴장 API를 사용한다.

## 방 생성과 초대 입장 (2026-12-28, PP-14 리뷰 반영)

웹은 [방 생성 R022](../../contracts/room/create.request.json)과 [초대 입장 R026](../../contracts/room/invite-join.request.json)에서 최상위 필드 `notice_version: "room-entry-v2"`과 `terms_accepted: true`를 반드시 보낸다. 서버는 누락·null·다른 버전을 422 `INVALID_REQUEST`, 약관 거절을 422 `CONSENT_REQUIRED`로 처리한다. 기존 `consents` 세 항목과 입장 후 변경 R029는 그대로다. [최초 동의 이력](../room-entry.md#최초-입장-동의-이력)에 구버전 영향과 검증 방법을 정리했다.

R022·R026 요청의 선택 필드 `request_id`와 R025에서의 게스트 세션 확보는 [재시도 예시와 오류 처리](../room-entry.md)를 참고한다. 게스트는 방을 만들기 전에 `POST /guest-sessions`로 세션을 확보한다.

## 입장 동의 기준 보완 (2026-12-25, PR #155)

12월 24일 노션 명세에는 `voice_sample` 거절 시 입장이 제한된다고 적혀 있었다. 이 폴더의 명세는 고쳤다. [PR #155에서 합의한 입장 기준](../room-contracts.md#회원방참여자-저장-구조)에 따라 세 동의 필드를 모두 보낸다. `ai_processing`은 반드시 `true`여야 하며, `voice_sample`과 `transcript`는 각각 동의 여부를 선택한다.

## 읽는 순서

| 문서 | 내용 | 옮긴 노션 문서의 수정 시각 |
|---|---|---|
| [메인 API 명세서](overview.md) | 공통 규칙, 오류 코드, 인증 | 2026-12-24 16:28 |
| [REST API 명세서](rest.md) | 브라우저와 Spring Boot가 주고받는 HTTP API 목록 | 2026-12-24 17:01 |
| [WebSocket 이벤트 명세서](websocket.md) | 브라우저와 Spring Boot가 주고받는 실시간 이벤트 | 2026-12-24 17:27 |
| [AI 인터페이스 명세서](ai-interface.md) | Spring Boot, 통역 워커, LiveKit 사이의 형식 | 2026-12-24 17:55 |
| [P0 요청·응답 초안 (팀 검토 전)](p0/README.md) | P0 API 80개의 공통 규칙, 공통 객체, 확인할 것 | 2026-12-24 16:57 |
| [P0 요청·응답: 로그인·내 정보·통화 (지호, 20개)](p0/auth-profile-call.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:53 |
| [P0 요청·응답: 방·초대·친구·DM·파일 (영민, 29개)](p0/room-friend-dm-file.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:54 |
| [P0 요청·응답: 동의·목소리 샘플·메시지 (소희, 12개)](p0/consent-voice-message.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:55 |
| [P0 요청·응답: 용어집·서버·채널·번역 (상철, 19개)](p0/glossary-server-translation.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:56 |

처음부터 저장소에서 쓴 문서도 있다.

- [STT·번역 입출력 형식](stt-translation.md): 워커 안의 STT·번역 함수가 주고받는 형식 (팀 확인 중)
- [TTS·입장 함수 입출력 형식](tts-room-functions.md): 워커가 부르는 TTS 함수와 Spring Boot 안의 입장 함수가 주고받는 형식 (제안)
- [TTS 기본 목소리 ID와 배정 규칙](tts-voice.md): 화자별 기본 목소리 ID(`default_01`~`default_04`) 배정과 합성 입력 규칙 (제안)
- [WebSocket 인증 전달 방식과 거부 응답](websocket-auth.md): `/ws/rooms/{room_id}` 첫 메시지 인증, 거부 코드, 회원 세션과의 구분 (제안)
- [통역음과 원음 전환 형식](livekit-audio.md): 통역 워커와 브라우저가 LiveKit으로 주고받는 형식 (제안)

API를 구현할 때는 `p0/`에서 해당 경로의 요청·응답 필드를 보고, 공통 규칙은 메인 API 명세서를 따른다.

## Controller와 Swagger

REST API를 Controller와 요청·응답 DTO로 옮겨 두었다. API 서버를 켜고 http://localhost:8080/swagger-ui.html 위쪽 목록에서 담당자를 고르면, 코드에서 자동 생성된 명세가 보인다.

| 담당 | 패키지(`backend/src/main/java/com/pingpong/api/`) | P0 | P1 | P2 | 내부 API |
|---|---|---|---|---|---|
| 지호 | `auth`, `profile`, `call`, `audit` | 19 | 8 | 3 | 1 |
| 영민 | `room`, `friend`, `dm`, `file`, `member`, `report`, `usage` | 24 | 10 | 10 | - |
| 소희 | `consent`, `voice`, `chat`, `notification` | 12 | 8 | 3 | - |
| 상철 | `game`, `glossary`, `server`, `translation`, `agent` | 19 | 15 | 6 | 1 |

- 아직 구현하지 않은 API는 501을 반환한다. 구현할 때 `throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED)`를 지우고 Service를 호출한다.
- P1과 P2의 담당은 REST API 명세서에 없어서 역할 분담의 기능 목록을 기준으로 나눴다. 필드가 미정이면 경로와 권한만 적었다.
- 패키지를 새로 만들면 `application.yaml`의 `springdoc.group-configs`에 추가해야 Swagger에 보인다.
- 필수 필드는 `@NotNull`, `null`이 될 수 있는 필드는 `@Nullable`을 붙인다. Controller와 DTO의 클래스 이름은 패키지가 달라도 겹치지 않게 짓는다.
- WebSocket 이벤트는 OpenAPI로 표현할 수 없어 [WebSocket 이벤트 명세서](websocket.md)를 본다.

## 고칠 때

1. API를 바꾸는 PR에서 이 폴더의 명세를 함께 고친다. 노션은 고치지 않는다.
2. REST API가 바뀌면 Controller와 DTO도 함께 고친다. Swagger는 코드를 따라 바뀐다.
3. JSON 예시가 바뀌면 `contracts/`의 예시와 테스트도 함께 고친다.
