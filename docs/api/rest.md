# REST API 명세서

> 팀 노션 문서(2026-12-24 17:01 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

| 항목 | 내용 |
|---|---|
| 버전 | v0.10 (Draft) |
| 최종 수정 | 2026-12-31 |
| 구간 | 브라우저 → Spring Boot |
| Base URL | `/api/v1` (표에서는 생략) |
| 상태 | 팀 검토 전. P1~P3 경로는 설계 후보 |

**2026.12.24 개정** · 변경 이력(팀 노션)

공통 규칙과 에러 코드는 **메인 API 명세서** 참고. 요청·응답 필드는 담당자가 구현하면서 확정하고, 함께 쓰는 형식만 13장에 정리.

P0는 전체 필수 범위다. 12/30에는 6자리 코드 발급과 입장, 1/6에는 공개 파티와 비공개 음성 명령 4종까지 검증한다. §1은 HTTP 메서드와 경로 조합을 한 번씩 센다. 내부 HTTP와 실시간 이벤트는 제외한다.

## 1. 한눈에 보기

| 장 | 분류 | P0 | P1 | P2 | P3 | 합계 | 담당 |
|---|---|---|---|---|---|---|---|
| 2 | 인증 · 계정 | 14 | 10 | - | - | 24 |  |
| 3 | 파티방 · 초대 | 16 | - | - | - | 16 |  |
| 4 | 통화 · 통역 설정 | 5 | 1 | - | - | 6 |  |
| 5 | 용어집 | 5 | 9 | - | - | 14 |  |
| 6 | 서버 · 채널 | 11 | 10 | - | - | 21 |  |
| 7 | 멤버 · 역할 | - | 7 | - | - | 7 |  |
| 8 | 채팅 · 파일 | 13 | 6 | 1 | - | 20 |  |
| 9 | 친구 · DM | 15 | - | - | - | 15 |  |
| 10 | 개인 통화 · 화면 공유 | 3 | - | 2 | - | 5 |  |
| 11 | 신고 · 제재 | - | - | 14 | - | 14 |  |
| 12 | AI 에이전트 | - | 1 | 6 | - | 7 |  |
|  | **합계** | 82 | 44 | 23 | - | 149 |  |

**인증 표기**

| 표기 | 대상 |
|---|---|
| Public | 인증 불필요 |
| User / Guest | 로그인 사용자 / 초대받은 비로그인 사용자 |
| Session | 기존 회원 또는 게스트의 세션 쿠키. 참여 조회 자체는 세션을 만들지 않는다. |
| 가입 대기 세션 | Google 인증은 마쳤지만 아직 회원이 아닌 브라우저의 세션 쿠키. 30분 동안 유효 |
| Participant / Host | 방 참여자 (게스트 포함) / 방장 |
| Member / Owner | 서버 멤버 / 서버 소유자 |
| Channel | 해당 채널이나 DM에 접근할 수 있는 사용자 |
| 권한 | 해당 역할 권한이 있는 사용자 (P1 이전에는 Owner) |
| Service / Admin | 서버 간 호출 / 서비스 운영자 |

## 2. 인증 · 계정

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | GET | `/auth/google` | Google OAuth 시작 (302) | Public |
| P0 | GET | `/auth/google/callback` | Google OAuth 콜백. 회원은 로그인, 처음 온 사람은 가입 화면으로 이동 (302) | Public |
| P0 | GET | `/auth/google/signup` | 가입 대기 중인 이메일 조회. Google과 이메일 가입이 함께 쓴다 | 가입 대기 세션 |
| P0 | POST | `/auth/google/signup` | Google 가입 완료와 로그인 | 가입 대기 세션 |
| P0 | POST | `/auth/email/code` | 인증번호 발송 (가입, 비밀번호 재설정) | Public |
| P0 | POST | `/auth/email/verify` | 가입용 인증번호 확인과 가입 대기 시작 | Public |
| P0 | POST | `/auth/signup` | 이메일 가입 완료와 로그인 | 가입 대기 세션 |
| P0 | POST | `/auth/password/login` | 이메일·비밀번호 로그인. 연속 5번 틀리면 잠금 | Public |
| P0 | POST | `/auth/password/reset` | 인증번호로 새 비밀번호 설정. 모든 기기에서 로그아웃하고 방에서 퇴장 | Public |
| P0 | POST | `/auth/logout` | 이 기기만 로그아웃. 이 기기에서 참여 중인 방에서도 퇴장 | User |
| P0 | POST | `/guest-sessions` | 게스트가 방을 만들기 전에 세션 쿠키 발급. 본문 없음, 204. 12/30 발표용이며 PP-48에서 삭제 | Public |
| P0 | GET | `/me` | 내 정보 조회 | User |
| P0 | PATCH | `/me` | 닉네임, 마지막 언어, AI 처리 동의, 활동 상태 수정. 프로필 사진은 아직 422. P1에서 자기소개·상태 메시지 추가 | User |
| P0 | PUT | `/me/password` | 비밀번호 변경. 다른 기기에서 로그아웃하고 방에서 퇴장 | User |
| P1 | GET | `/users/{user_id}` | 다른 사용자 프로필 조회 | User |
| P1 | PATCH | `/servers/{server_id}/members/me` | 서버별 닉네임·프로필 수정 | Member |
| P1 | GET | `/me/privacy` | 개인정보·수신 범위 조회 | User |
| P1 | PATCH | `/me/privacy` | DM·친구 요청 수신 범위 수정 | User |
| P1 | GET | `/me/sessions` | 로그인 기기·세션 목록 | User |
| P1 | DELETE | `/me/sessions/{session_id}` | 세션 종료 | User |
| P1 | GET | `/me/settings` | 개인 설정 조회 (기기 간 동기화) | User |
| P1 | PATCH | `/me/settings` | 테마, 글자 크기, 단축키, 화면 공유 기본값 저장 | User |
| P1 | GET | `/me/notification-settings` | 알림 설정 조회 | User |
| P1 | PATCH | `/me/notification-settings` | 전체·서버·채널별 알림 수정 | User |

### 알림 설정 (PP-114)

`GET /me/notification-settings`와 `PATCH /me/notification-settings`는 로그인한 본인의 `user_id`, 기본 `mode`(ALL, MENTIONS, MUTE), `mentions`(기본 true), `allow_mentions_when_muted`(기본 false), `targets`, 알림을 끈 DM의 ID 배열 `muted_dms`, 놓친 DM을 찾는 데 쓰는 `dms`를 반환한다. 최초 모드는 ALL이다. 기기별 데스크톱 선호와 OS 권한은 전송하지 않는다.

- targets는 가입 서버와 그 안에서 읽기 권한이 있는 문자·공지 채널 목록이다. 읽을 수 있는 채널이 없어도 서버 행은 유지한다. 각 항목의 필드는 server_id, server_name, channel_id, channel_name, mode, latest_seq, can_write다. latest_seq는 복구 기준인 채널의 마지막 커밋 순번 문자열이며 빈 채널은 0이다. can_write는 해당 회원의 채널별 쓰기 권한을 반영한다. 작성창 표시용이며 서버가 전송 시 실제 권한을 다시 확인한다. 서버 행의 채널 필드는 null이고 mode가 null이면 상속한다.
- dms는 글이 하나 이상 있는 내 1:1 DM 목록이며 목록에서 숨긴 대화도 포함한다. 각 항목은 `{"channel_id": "dm_41", "latest_seq": "3", "can_write": true}` 형식이다. 연결이 끊긴 동안 놓친 DM은 latest_seq와 마지막으로 받은 순번을 비교해 [메시지 조회](#8-채팅--파일)의 after·through로 읽는다. can_write는 서로 연락할 수 있는지이며 어느 쪽이든 차단했으면 false다. false인 대화의 지난 글은 알리지 않는다. 알림을 끈 대화도 dms에 나오지만 웹은 그 대화의 놓친 글을 알리지 않는다. 그룹 DM은 넣지 않아, 끊긴 동안 온 그룹 글의 팝업은 복구하지 않는다.
- PATCH는 기본 필드 중 바꿀 항목만 보내거나, server_id 또는 channel_id 하나와 mode만 보낸다. 범위별 INHERIT는 예외를 삭제한다. 채널, 서버, 기본 순으로 첫 명시값을 적용한다. 무음 중 개인 멘션은 두 스위치가 모두 켜진 경우만 허용한다.
- channel_id에 DM을 보내면 `MUTE`(그 대화만 끄기)와 `INHERIT`(다시 켜기)만 받는다. DM은 targets가 아니라 muted_dms에 나온다. 그룹에서 나가면 설정도 지워진다.
- 성공은 200, 미인증은 401, 접근 불가 대상은 403, 잘못된 범위 조합 또는 모드는 422다.

## 3. 파티방 · 초대

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | POST | `/rooms/draft` | 자연어로 방 설정 초안 생성 | User |
| P0 | POST | `/rooms` | 파티방 생성, 초대 링크 발급 | User |
| P0 | GET | `/rooms` | 공개 파티 목록. 게임과 언어로 필터링하고 빈자리와 링크 코드를 반환 | User |
| P0 | GET | `/rooms/{room_id}` | 방 상태·참여자·내 설정 조회 (재접속 시 복구용) | Participant |
| P0 | GET | `/invites/{code}` | 초대 정보 조회. 링크 코드와 6자리 코드 공용 | Public |
| P0 | POST | `/invites/{code}/join` | 입장, `room_token`·`livekit_token` 발급 | Public |
| P0 | POST | `/rooms/{room_id}/invite-message` | 고른 언어와 말투로 초대 문구 생성 | Participant |
| P0 | GET | `/room-sessions/current` | 세션에 연결된 현재 참여 조회 | Session |
| P0 | POST | `/room-sessions/resume` | 기존 참여자로 복귀, 방·통화 토큰 교체 | Session |
| P0 | PUT | `/rooms/{room_id}/participants/me/call` | 통화 연결 확인 또는 방 대기 전환 | Participant |
| P0 | DELETE | `/rooms/{room_id}/participants/me` | 퇴장 | Participant |
| P0 | PUT | `/rooms/{room_id}/participants/me/consents` | 동의 항목 변경 | Participant |
| P0 | POST | `/webhooks/livekit` | LiveKit 입장·퇴장 이벤트 수신 | Service |
| P0 | PATCH | `/rooms/{room_id}` | 공개 범위, 게임, 맵 변경. 용어 팩 교체와 권한 범위(`permissions`) 변경은 P1 | Host |
| P0 | POST | `/rooms/{room_id}/invite-code` | 6자리 코드 발급·재발급. 이전 6자리 코드만 만료 | Host |
| P0 | DELETE | `/rooms/{room_id}/participants/{participant_id}` | 방에서 내보내기. 회원은 계정별 재입장 제한, 게스트는 초대 교체 | Host |

## 4. 통화 · 통역 설정

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | PATCH | `/rooms/{room_id}/participants/me/settings` | [발화·수신 언어, 통역 on/off](p0/auth-profile-call.md#patch-roomsroom_idparticipantsmesettings). P2에서 `filter_mode` 추가 | Participant |
| P0 | POST | `/rooms/{room_id}/livekit-token` | LiveKit 토큰 재발급 | Participant |
| P0 | POST | `/voice-samples` | 녹음 메타데이터 등록, S3 업로드 URL 발급 | User / Guest |
| P0 | DELETE | `/voice-samples/{voice_sample_id}` | 녹음·특징값 삭제 | 본인 |
| P0 | GET | `/rooms/{room_id}/metrics` | 이 방의 통역 지연 조회 | Participant |
| P1 | GET | `/admin/usage` | 통역 처리량·AI 비용 조회 | Admin |

목소리 복제는 [샘플 전용 명세](voice-sample.md#설정과-보관)를 따른다. 등록·인식·미리 듣기·사용 가능 여부와 방별 `GET`·`PUT /rooms/{room_id}/participants/me/voice-sample`의 필드와 결과를 그곳에서 확인한다.

## 5. 용어집

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | GET | `/games` | 지원 게임·맵 목록 | Public |
| P0 | GET | `/glossary` | 게임의 기본 용어 목록 (`game`, `map`) | Public |
| P0 | GET | `/rooms/{room_id}/glossary` | 방 용어 목록 | Participant |
| P0 | POST | `/rooms/{room_id}/glossary` | 용어 등록, 오역 교정. 방에 이미 등록된 용어를 고칠 때는`glossary_edit` 권한 확인 | Participant |
| P0 | POST | `/rooms/{room_id}/glossary/preview` | 모국어로 쓴 뜻을 참여자 언어별 표현으로 변환. 저장하지 않음 | Participant |
| P1 | GET | `/rooms/{room_id}/utterances/{utterance_id}/back-translation` | 내 발화가 전달된 뜻을 모국어 역번역으로 확인 (`lang`) | 화자 |
| P1 | POST | `/rooms/{room_id}/utterances/{utterance_id}/reports` | '통역 확인 요청'. 화자에게 `utterance.reported` 전송 | Participant |
| P1 | POST | `/games/drafts` | 미등록 게임의 용어 팩 연결, 부족한 용어 초안 생성 | User |
| P1 | DELETE | `/rooms/{room_id}/glossary/{term_id}` | 등록 용어 삭제, 기본 용어로 복귀. MVP에 포함 (PP-23) | 등록자 / Host |
| P1 | GET | `/glossary-sets` | [내 용어집과 서버 용어집 목록](p0/glossary-server-translation.md#glossary-sets) | User |
| P1 | POST | `/glossary-sets` | 방 용어를 내 용어집이나 서버 용어집으로 저장 | User |
| P1 | GET | `/glossary-sets/{glossary_set_id}` | 저장한 용어집의 용어 보기 | User |
| P1 | DELETE | `/glossary-sets/{glossary_set_id}` | 저장한 용어집 삭제 | 본인 / 용어집 관리 권한 |
| P1 | POST | `/rooms/{room_id}/glossary-sets` | 저장한 용어집을 방에 불러오기 | Host |

**등록과 교정 (P0)**

1. 사용자가 단어와 뜻을 모국어로 입력
2. `POST /rooms/{room_id}/glossary/preview`로 언어별 표현을 받아, 지금 뜻과 번역을 새 번역과 함께 표시
3. 사용자가 확인하면 `POST /rooms/{room_id}/glossary`로 저장. 다음 발화부터 적용

언어별 표현을 이미 알면 2번 없이 바로 저장 가능. 뜻만 바꿔 저장하면 번역은 바뀌지 않으므로, 저장하기 전에 화면에서 알림.

**'통역 확인 요청' 보정 (P1, 1/6 체험 필수)**

1. 청자가 자막에서 '통역 확인 요청' 선택 → `POST .../reports`. 요청과 성공 응답(`204`) 모두 본문이 없으며, 화자의 글은 청자에게 주지 않음
2. 화자만 `utterance.reported`로 자기가 한 말, 모국어 역번역, 뜻 후보를 받음
3. 화자가 뜻을 고르거나 입력하면 화면이 `glossary/preview`(`target_lang`은 청자가 들은 언어)와 용어 등록을 이어서 부르고 바뀐 번역을 보여 줌. 다음 발화부터 적용

`POST .../reports`

- 들은 언어는 서버가 워커의 `utterance.finalized`에서 찾음. 통화 중에 바꿀 수 있어 화면의 지금 설정을 보내지 않음
- 통역이 끝난 지 30분이 지났거나, 화자가 방을 나갔거나, 요청한 사람이 통역으로 듣지 않은 발화면 `410 UTTERANCE_EXPIRED`. 화면은 방 용어집에서 직접 고치게 안내
- 같은 발화를 같은 언어로 다시 요청하면 처음 만든 결과를 다시 보내고 AI를 부르지 않음
- AI 횟수는 요청한 청자의 것으로 셈. 역번역을 만들지 못하면 `502 AI_FAILED`이고 화자에게 아무것도 보내지 않음
- 화자가 먼저 확인하는 `GET .../back-translation`은 내 자막이 보이는 화면이 생길 때까지 `501`

## 6. 서버 · 채널

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | POST | `/servers` | 서버 생성. `template`으로 처음 채널 구성 선택. P1에서 `visibility` 추가 (생략하면 private) | User |
| P0 | GET | `/servers` | 내 서버 목록 | User |
| P0 | GET | `/servers/{server_id}` | 서버·카테고리·채널·멤버 조회 | Member |
| P0 | POST | `/servers/{server_id}/categories` | 카테고리 생성 | Owner |
| P0 | POST | `/servers/{server_id}/channels` | 채널 생성 (`text`, `voice`, `announcement`). P1에서 `forum`, `stage` 추가 | Owner |
| P0 | POST | `/channels/{channel_id}/join` | 음성 채널 입장 (응답은 파티방 입장과 동일) | Member |
| P0 | POST | `/servers/{server_id}/invites` | 서버 초대 링크 생성 | 초대 권한 |
| P0 | GET | `/servers/{server_id}/invites` | 유효한 초대 목록 | 초대 권한 |
| P0 | DELETE | `/servers/{server_id}/invites/{code}` | 초대 만료 | 생성자 / Owner |
| P0 | GET | `/server-invites/{code}` | 서버 초대 정보 조회 | Public |
| P0 | POST | `/server-invites/{code}/join` | 서버 가입. [규칙이 있으면 동의한 번호 필요](#server-onboarding) | User |
| P1 | PATCH | `/channels/{channel_id}` | [채널 이름 변경](#channel-manage) | 채널 관리 권한 |
| P1 | DELETE | `/channels/{channel_id}` | [채널 삭제](#channel-manage) | 채널 관리 권한 |
| P1 | GET | `/channels/{channel_id}/permissions` | 문자·공지·음성 채널 권한 조회 (기본 비활성) | Owner |
| P1 | PUT | `/channels/{channel_id}/permissions` | 문자·공지·음성 채널 권한 교체·초기화 (기본 비활성) | Owner |
| P1 | POST | `/servers/{server_id}/clone` | [카테고리·채널 구성을 복사해 새 서버 생성](#server-copy) | Owner |
| P1 | PATCH | `/servers/{server_id}/onboarding` | [이용 규칙·환영 문구 설정](#server-onboarding) | Owner, 관리자 |
| P1 | PUT | `/servers/{server_id}/rules/seen` | [서버 규칙을 읽었다고 저장](#server-onboarding) | Member |
| P1 | PATCH | `/servers/{server_id}` | [이름·대표 게임·공개 범위·초대 범위 수정](#public-servers) | Owner |
| P1 | POST | `/servers/{server_id}/join` | [공개 서버 가입](#public-servers). 비공개이면 `NOT_FOUND`. [규칙이 있으면 동의한 번호 필요](#server-onboarding) | User |
| P1 | GET | `/discover/servers` | [공개 서버 검색](#public-servers). `q`, `game`, `official`로 필터링, 공식 서버 우선 | User |

채널에 별도 설정이 있으면 서버 멤버 기본값보다 [채널별 권한 규칙](../features/permissions.md#pp-104)을 우선한다([N11 합의](../agreements/README.md#history)). 서버 채널에서 메시지를 보내려면 읽기와 쓰기가 모두 허용되어야 한다. 두 권한은 각각 합산하므로 서로 다른 역할에서 받아도 된다.

<a id="channel-permission-proposal"></a>

**채널 권한 설정 (R065·R066, 화면 10.13)**

`GET`과 `PUT /api/v1/channels/{channel_id}/permissions`는 기본 비활성이다. 로그인한 요청은 이 상태에서 501을 받는다. 격리 시험에서만 Spring 설정 `pingpong.channel-permissions.enabled=true`로 활성화한다. 웹은 501을 받으면 편집을 열지 않는다. 채널 목록 숨김은 [PP-105](#channel-manage)에서 연결했다. 운영에서는 [남은 확인](../features/permissions.md#pp-104)이 끝난 뒤 켠다.

- 서버는 채널에서 서버와 소유자를 확인한다. 회원 세션이 없으면 401 `LOGIN_REQUIRED`, 소유자가 아니거나 채널이 없으면 403 `FORBIDDEN`이다. DM과 접속·발언 규칙이 섞인 채널도 403으로 거절하며 저장값을 건드리지 않는다.
- 음성 채널은 읽기 규칙만 받는다. 읽을 수 있으면 들어갈 수 있다. 쓰기 규칙을 보내면 422 `INVALID_REQUEST`다. 저장하면서 읽기 권한을 잃은 사람은 통화에서 나가고 `participant.left`(`reason: access_lost`)를 받는다.
- GET은 200과 함께 `channel_id`(문자열), `configured`(설정 존재), `is_private`(비공개 여부), `rules`(배열), `version`(현재 설정을 나타내는 문자열)을 반환한다. 미설정은 두 불리언이 false이고 규칙은 빈 배열이다.
- PUT은 직전 GET 또는 PUT의 `version`과 `operation`을 받는다. 성공하면 200과 함께 GET과 같은 형식으로 저장 결과를 돌려준다. 요청에 서버 ID나 소유자 ID는 보내지 않는다.
- [replace](../../contracts/server/channel-permissions.request.json)는 `is_private`(boolean), `rules`도 필수다. 목록 전체를 교체한다. 소유자 외의 멤버는 동작마다 개인 → 역할·관리자 → 전체 멤버 순서로 검사한다. 생략한 대상은 다음 단계로 넘어가며, 일치하는 규칙이 끝까지 없으면 거절한다. 일반 채널도 설정이 있는 동안에는 서버 기본값을 적용하지 않는다. 빈 배열은 소유자만 허용한다. 비공개 해제만으로 전체 멤버에게 열리지 않는다.
- 예를 들어 일반 채널에서 특정 멤버의 쓰기만 막으려면 전체 멤버의 읽기·쓰기 허용과 해당 개인의 쓰기 거부를 함께 저장한다. 개인의 쓰기 거부만 저장하면 다른 멤버의 읽기까지 막힌다. 화면은 처음 예외를 편집할 때 기존 전체 멤버 허용을 포함한다. 문자 채널은 읽기와 쓰기, 공지 채널은 읽기만 해당한다.
- [reset](../../contracts/server/channel-permissions.reset.request.json)은 `operation`과 `version`만 받는다. 일반 채널은 미설정으로 돌아간다. 비공개 채널은 비공개 상태와 빈 규칙을 유지한다.
- 각 규칙은 `action`(read/write), `audience`(everyone/admin/role/user), `target_id`(role·user는 해당 서버의 역할·회원 ID, everyone·admin은 명시적 null), `allowed`(boolean)를 모두 포함한다. [응답 예시](../../contracts/server/channel-permissions.response.json)의 규칙은 동작·대상 종류·ID 순으로 정렬한다.
- 같은 대상·동작의 중복, 비공개 전체 허용, 소속이 다른 대상, 필드 누락·추가·타입 오류는 422 `INVALID_REQUEST`다. 저장 상태와 버전이 다르면 409 [`CHANNEL_PERMISSIONS_CHANGED`](../../contracts/error.channel_permissions_changed.json)다. GET으로 최신 설정과 차이를 확인한 뒤 다시 저장한다. 응답이 유실돼도 이전 요청을 자동으로 덮어쓰지 않는다.

<a id="channel-manage"></a>

**비공개 채널 숨기기, 채널 이름 변경과 삭제 (R063·R064)**

- `GET /servers/{server_id}`는 읽을 수 없는 채널을 아예 넣지 않는다. 음성 채널의 통화 명단과 모집 글도 함께 빠진다. 채널이 모두 가려진 카테고리는 이름도 빼고, 원래 빈 카테고리는 그대로 둔다.
- 음성 채널은 읽을 수 있으면 들어갈 수 있다. 읽을 수 없으면 `POST /channels/{channel_id}/join`이 403 `FORBIDDEN`이다. 통화 중에 역할 회수나 삭제, 채널 권한 변경으로 읽을 수 없게 되면 바로 내보낸다. 다른 역할이나 개인 허용으로 아직 읽을 수 있으면 남는다.
- R063과 R064는 소유자, 관리자, 채널 관리가 켜진 역할이 쓴다. 이 권한이 있어도 읽을 수 없는 채널은 바꾸거나 지우지 못한다. 권한이 없을 때와 없는 채널일 때 모두 403 `FORBIDDEN`이다. 화면은 서버 상세의 `can_manage_channels`로 메뉴를 보여 준다.
- R063은 [새 이름](../../contracts/server/channel-update.request.json)을 받고 200과 [저장한 이름](../../contracts/server/channel-update.response.json)을 돌려준다. 이름은 1~26자이고 앞뒤 공백은 뺀다. 규칙에 맞지 않으면 422 `INVALID_REQUEST`다. 통화 중인 음성 채널이면 방 이름도 바꾸고 `room.updated`를 보낸다.
- R064는 본문 없이 보내고 204를 받는다. 채널의 글과 그 반응·고정, 알림 설정, 권한 설정을 함께 지우며 되돌릴 수 없다. 지운 글의 보관본과 아직 전달하지 않은 삭제 기록도 함께 지운다. 통화 중인 음성 채널이면 모두 내보낸다. 서버 초대 링크는 채널에 속하지 않으므로 그대로 둔다.

<a id="public-servers"></a>

### 공개·공식 서버 (P1)

- 서버는 비공개로 시작하고 소유자만 공개로 바꿈. 공개 서버는 로그인한 회원이 검색할 수 있다. 차단 중인 회원은 가입할 수 없다.
- 공식 표시(`official`)는 소유자의 `account_type`이 `business`이고 서버의 `visibility`가 `public`일 때 자동으로 붙음. 요청으로 바꿀 수 없음
- `account_type`은 서비스 운영자만 변경. 바꾸는 API는 없고 [DB에서 직접 바꿈](../architecture/server-channels.md#pp-106)
- 파티의 `server_id`는 모집하는 장소를 뜻함. 파티는 서버에 속하지 않음

**R069** 소유자가 [바꿀 값만](../../contracts/server/update.request.json) 보낸다. 200과 [바뀐 `Server`](../../contracts/server/update.response.json)를 받는다.

| 필드 | 형식 | 의미 |
|---|---|---|
| `name` | 문자열 | 서버 이름. 만들 때와 같은 규칙 |
| `game` | 문자열 또는 null | 대표 게임 키(`GET /games`). null이면 지운다 |
| `visibility` | 문자열 | `public`, `private`. 비공개로 돌려도 이미 들어온 멤버는 남는다 |
| `members_can_invite` | 불리언 | `true`이면 멤버 누구나 서버 초대 링크를 만든다. 새 서버와 기존 서버 모두 `true`로 시작한다. `false`이면 소유자, 관리자, [초대하기를 켠 역할](#custom-roles)만 만들고 다른 멤버가 만든 링크는 멈춘다 |

소유자가 아니거나 없는 서버이면 403 `FORBIDDEN`, 빈 요청이나 잘못된 값, `official`처럼 바꿀 수 없는 필드가 있으면 422 `INVALID_REQUEST`이고 아무것도 바꾸지 않는다.

**R070** 가입 화면을 연 회원을 [`expected_user_id`](../../contracts/server/join.request.json)로 보낸다. 로그인한 회원과 다르면 403 `FORBIDDEN`, 빠졌으면 422 `INVALID_REQUEST`이고 가입하지 않는다. 공개 여부를 확인한 뒤 차단 중이면 기존 멤버 행이 있어도 403 `SERVER_BANNED`다. 강퇴·탈퇴 후에는 초대 없이 다시 가입할 수 있다. 가입 또는 재가입하면 201, 이미 활성 멤버이면 200과 [`Server`](../../contracts/server/join.response.json)를 받는다. 비공개 서버와 없는 서버는 똑같이 404 `NOT_FOUND`로 답해 서버가 있는지 알리지 않는다.

**R071** 200과 [찾은 서버](../../contracts/server/discover.response.json)를 최대 50개 받는다. 공식 서버가 먼저, 그다음은 멤버가 많은 순서다.

| 쿼리 | 의미 |
|---|---|
| `q` | 서버 이름에 들어 있는 글자. 대소문자를 가리지 않는다 |
| `game` | 대표 게임 키. 없는 게임이면 422 `INVALID_REQUEST` |
| `official` | `true`이면 공식 서버만, `false`이면 공식이 아닌 서버만 |

| 응답 필드 | 형식과 의미 |
|---|---|
| `server_id`, `name` | 서버 ID와 이름 |
| `game` | 대표 게임 키. 고르지 않았으면 null |
| `visibility` | 항상 `public` |
| `official` | 공식 표시 |
| `member_count` | 소유자를 포함하고 차단된 회원을 뺀 멤버 수 |
| `langs` | 차단된 회원을 제외한 멤버가 계정에 정한 말하기 언어. 쓰는 사람이 많은 순서이며 정한 사람이 없으면 빈 배열 |

<a id="server-copy"></a>

### 서버 복사 (P1)

**R067** 소유자가 [새 서버 이름](../../contracts/server/clone.request.json)을 보낸다. 201과 [새 `Server`](../../contracts/server/clone.response.json)를 받는다. 채널은 `GET /servers/{server_id}`로 읽는다.

- 카테고리와 채널의 이름, 종류, 순서를 복사한다. ID는 모두 새로 만든다.
- 대화, 멤버, 초대, 역할, 가입 안내는 복사하지 않는다. 새 서버는 비공개이고 대표 게임이 없다.
- 비공개 채널은 비공개로 복사한다. 허용한 역할과 멤버는 복사하지 않으므로 소유자만 읽는다. 다른 채널은 권한 설정 없이 만든다.
- 복사한 뒤에는 어느 쪽을 바꿔도 다른 쪽에 영향이 없다.

소유자가 아니거나 없는 서버이면 403 `FORBIDDEN`, 이름이 비었거나 26자를 넘으면 422 `INVALID_REQUEST`이고 아무것도 만들지 않는다.

<a id="server-onboarding"></a>

### 가입 규칙과 환영 글 (P1)

서버 상세(`GET /servers/{server_id}`)의 `onboarding`으로 읽는다.

| 필드 | 의미 |
|---|---|
| `rules` | 이용 규칙. 없으면 `null` |
| `rules_version` | 규칙을 쓰거나 고칠 때마다 오르는 번호. 쓴 적이 없으면 0 |
| `rules_unread` | 조회한 멤버가 지금 규칙을 아직 읽지 않았는지 |
| `can_edit` | 조회한 멤버가 가입 안내를 고칠 수 있는지. 소유자와 관리자만 `true` |
| `welcome_channel_id` | 환영 글을 올릴 채널. 고르지 않았거나 `can_edit`이 `false`이면 `null` |
| `welcome_text` | 환영 문구. 없거나 `can_edit`이 `false`이면 `null` |

**R068** 소유자나 관리자가 [바꿀 값만](../../contracts/server/onboarding.request.json) 보낸다. 200과 [바뀐 `onboarding`](../../contracts/server/onboarding.response.json)을 받는다. `rules`는 앞뒤 공백을 뺀 1000자까지이고, 비었거나 `null`이면 지운다. 같은 글이면 번호가 오르지 않는다. `welcome_text`는 300자까지이고 지우는 방법은 같다. `welcome_channel_id`는 이 서버의 `text` 채널만 받고 `null`이면 환영 글을 올리지 않는다. 다른 채널이거나 고치는 사람이 볼 수 없는 채널이면 404 `NOT_FOUND`, 빈 요청이나 모르는 필드, 너무 긴 글이면 422 `INVALID_REQUEST`이고 아무것도 바꾸지 않는다.

**R147** 멤버가 [화면에 보인 규칙의 번호](../../contracts/server/rules-seen.request.json)를 보낸다. 204를 받는다. 그사이 규칙이 또 바뀌었으면 `rules_unread`가 남는다.

**가입** 초대 정보와 공개 서버 검색은 `rules`와 `rules_version`을 함께 준다. R062와 R070은 [가입 화면을 연 회원과, 규칙이 있으면 동의한 규칙의 번호](../../contracts/server/join.request.json)를 보낸다. 로그인한 회원과 다르면 403 `FORBIDDEN`이고, 읽지 않은 회원의 동의로 남기지 않는다. 본문 없이 보내는 이전 웹의 R062는 규칙이 없을 때만 가입한다. 번호가 없거나 지금 규칙과 다르면 409 `SERVER_RULES_NOT_AGREED`이고 가입하지 않는다. 규칙을 다시 받아 보여 준다. 이미 멤버이면 규칙을 확인하지 않고 200을 준다. 차단된 사람이면 403 `SERVER_BANNED`이고 규칙에 동의해도 가입할 수 없다.

**환영 글** 처음 가입하면(201) 고른 채널에 [`MEMBER_JOINED` 메시지](general/chat.md#member-joined)를 저장하고 W12로 보낸다. 가입이 취소되면 환영 글도 남지 않는다.

## 7. 멤버 · 역할

[기본 역할과 관리자 변경](#member-admin) · [서버별 역할과 겸임](#custom-roles)

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P1 | GET | `/servers/{server_id}/members` | 멤버 목록 (역할 포함) | Member |
| P1 | GET | `/servers/{server_id}/roles` | 역할 목록 | Member |
| P1 | POST | `/servers/{server_id}/roles` | 역할 생성 (이름, 색상, 권한) | Owner |
| P1 | PATCH | `/servers/{server_id}/roles/{role_id}` | 역할 수정, 순서 변경 | Owner |
| P1 | DELETE | `/servers/{server_id}/roles/{role_id}` | 역할 삭제 | Owner |
| P1 | PUT | `/servers/{server_id}/members/{user_id}/roles/{role_id}` | 역할 부여 | Owner |
| P1 | DELETE | `/servers/{server_id}/members/{user_id}/roles/{role_id}` | 역할 회수 | Owner |

<a id="member-admin"></a>

### 기본 역할과 관리자 변경

**R072** 로그인한 회원이 자신이 속한 서버의 멤버 목록을 조회한다. 요청 본문은 없다. 성공하면 200과 [목록 예시](../../contracts/member/list.response.json) 형식의 JSON을 받는다. 아래 값은 모두 필수다.

| 필드 | 형식 | 의미 |
|---|---|---|
| `server_id`, `server_name` | 문자열 | 조회한 서버의 ID와 표시 이름 |
| `can_assign_admin` | 불리언 | 요청자가 이 서버의 소유자이면 true. 화면 표시용이며 서버가 변경 때 다시 검사한다. |
| `can_moderate` | 불리언 | 소유자 또는 서버에서 사용자 제재를 명시적으로 위임받은 회원이면 true. 차단 목록 진입에 사용한다. |
| `members` | 배열 | 차단된 회원을 제외한 현재 멤버 목록 |
| `members[].can_moderate` | 불리언 | 요청자가 현재 대상에게 제재를 적용할 수 있는지 표시한다. 실행 시 다시 확인한다. |
| `members[].timeout_until` | UTC ISO 8601 또는 null | 본인 또는 제재할 수 있는 대상의 유효한 타임아웃 종료 시각. 대상이 아니거나 제한이 끝났으면 null이다. |
| `members[].user_id` | 문자열 | 변경할 대상의 회원 ID |
| `members[].nickname`, `members[].tag` | 문자열 | 표시 이름과 앞자리 0을 유지한 네 자리 식별번호 |
| `members[].role` | 문자열 | `owner` 소유자, `admin` 관리자, `member` 일반 멤버 |
| `members[].can_delete_messages` | 불리언 | 요청자가 읽을 수 있는 채널에서 해당 작성자의 일반 글을 삭제할 수 있는지 표시한다. 실제 삭제 시 R082가 다시 확인한다. |
| `members[].role_ids` | 문자열 배열 | 해당 멤버가 맡은 서버별 역할 ID를 상위부터 나열한다. 기본 역할과 관리자는 제외하며, 배정이 없으면 빈 배열이다. |
| `members[].status` | 문자열 | 지금 보이는 [활동 상태](p0/README.md#user). 접속하지 않았거나 한쪽이라도 차단한 사이면 `offline`이다. 이전 서버는 보내지 않는다. |

**R077·R078** 서버 소유자가 다른 멤버에게 관리자 또는 해당 서버의 역할을 부여하거나 회수한다. `role_id`는 `admin` 또는 R073의 역할 ID다. 예를 들어 `/api/v1/servers/s_1/members/u_3/roles/admin`에 본문 없이 PUT 또는 DELETE를 보낸다. 이미 같은 상태여도 204로 응답하며 본문은 없다. 화면은 R072를 다시 호출한다. 응답을 잃었을 때도 목록을 확인해 실제 결과를 표시한다.

세 경로 모두 요청자를 로그인 세션으로 식별한다. 로그인하지 않았으면 401 `LOGIN_REQUIRED`, 서버에 속하지 않으면 403 `FORBIDDEN`이다. 소유자가 아닌 사람의 변경과 소유자 본인에 대한 변경도 403이다. 소유자가 서버에 없는 대상을 지정하거나 지원하지 않는 역할 ID를 사용하면 404 `NOT_FOUND`다.

<a id="custom-roles"></a>

### 서버별 역할과 겸임

**R073** 멤버가 조회하면 200과 [역할 목록](../../contracts/member/roles.response.json)을 받는다. `server_id`는 요청한 서버 ID다. `roles`에는 직접 만든 역할만 순서대로 들어가며 처음에는 빈 배열이다.

| 역할 필드 | 형식과 의미 |
|---|---|
| `role_id` | 서버가 발급하는 문자열. 이름이나 순서를 바꿔도 유지된다. |
| `name` | 앞뒤 공백을 제거한 표시 이름, 1~40자 |
| `color` | `#` 다음에 16진수 여섯 자리. 예를 들어 `#2563EB` |
| `position` | 1부터 연속되는 정수. 작은 수가 상위다. |
| `manage_members` | 불리언. 자기보다 하위인 멤버를 관리할 수 있다. 역할 배정 권한은 포함하지 않는다. |
| `manage_channels` | 불리언. 기존 채널의 관리 권한이다. 채널 생성이나 메시지 읽기·쓰기는 별도로 검사한다. |
| `create_invites` | 불리언. 서버의 [`members_can_invite`](#public-servers)가 `false`여도 서버 초대 링크를 만들고 볼 수 있다. |
| `pin_messages` | 불리언. 소유자에게만 반환한다. 열람 가능한 채널의 메시지를 고정·해제한다. 삭제 권한과 별개다. |
| `manage_messages` | 불리언. 소유자에게만 반환한다. 읽을 수 있는 서버 채널에서 동급·하위 작성자의 글을 삭제할 수 있다. 소유자 글과 타인 글 수정은 제외한다. |
| `manage_glossary` | 불리언. 서버 용어집을 저장하고 지울 수 있다. 불러오기는 이 권한이 없어도 된다. |

- **R074** 소유자가 [생성 요청](../../contracts/member/role.create.request.json)의 필드를 보내면 맨 아래에 추가하고 201과 역할 객체 하나를 반환한다. `manage_glossary`, `pin_messages`, `manage_messages`는 생략하면 각각 `false`다.
- **R075** 생성 필드 및 `position` 중 변경할 값을 보낸다. `manage_messages`와 `pin_messages`는 각각 생략하면 기존 값을 유지한다. 명시한 경우에도 사용자 제재·서버 설정 위임은 유지한다. [순서 변경](../../contracts/member/role.update.request.json)은 대상 역할을 지정한 위치로 옮기고 나머지 역할의 상대 순서를 유지한다. 200과 변경한 역할 객체 하나를 반환한다.
- **R076** 본문 없이 삭제하면 배정도 함께 삭제하고 빈 순위를 당긴다. 성공 시 204이며 응답 본문은 없다.
- 로그인하지 않으면 401 `LOGIN_REQUIRED`, 비멤버가 조회하거나 소유자 외에 변경을 요청하면 403 `FORBIDDEN`이다. 서버에 없는 역할의 수정·삭제는 404 `NOT_FOUND`, 잘못된 이름·색상·순위는 422 `INVALID_REQUEST`다.

겸임하면 각 관리 권한을 하나 이상의 역할이 허용하는지 검사한다. 멤버 관리는 두 사람의 가장 높은 역할을 비교해 소유자, 관리자, 서버별 역할, 일반 멤버 순으로 엄격히 하위인 대상만 허용한다. 순위 변경·회수·삭제 후 다음 요청에서 다시 계산한다. 역할 변경은 소유자만 가능하다.

## 8. 채팅 · 파일

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | GET | `/channels/{channel_id}/messages` | 메시지 목록 (`before`, `limit`, `thread_root_id`) | Channel |
| P0 | POST | `/channels/{channel_id}/messages` | 메시지 전송 (답장, 스레드, 멘션, 첨부 포함) | Channel |
| P0 | PATCH | `/channels/{channel_id}/messages/{message_id}` | 메시지 수정 | 작성자 |
| P0 | DELETE | `/channels/{channel_id}/messages/{message_id}` | 메시지 삭제 | 작성자 / Owner |
| P0 | POST | `/channels/{channel_id}/translations` | 메시지 번역 (여러 건) | Channel |
| P0 | PUT | `/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | 이모지 반응 추가 | Channel |
| P0 | DELETE | `/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | 이모지 반응 취소 | 본인 |
| P0 | GET | `/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | 반응 참여자 조회 | Channel |
| P0 | GET | `/channels/{channel_id}/pins` | 고정 메시지 목록 | Channel |
| P0 | PUT | `/channels/{channel_id}/messages/{message_id}/pin` | 메시지 고정 | Owner / 고정 권한 / DM 참여자 |
| P0 | DELETE | `/channels/{channel_id}/messages/{message_id}/pin` | 고정 해제 | Owner / 고정 권한 / DM 참여자 |
| P0 | POST | `/files` | 파일 메타데이터 등록, S3 업로드 URL 발급 | User |
| P0 | GET | `/files/{file_id}` | 접근 권한 확인 후 다운로드용 서명 URL 발급 | Channel |
| P1 | GET | `/messages/search` | 메시지 검색 (`q`, `author`, `channel`, 기간) | User |
| P1 | POST | `/channels/{channel_id}/scheduled-messages` | 예약 전송 등록 | Channel |
| P1 | GET | `/me/scheduled-messages` | 내 예약 목록 | User |
| P1 | DELETE | `/me/scheduled-messages/{scheduled_id}` | 예약 취소 | 본인 |
| P1 | GET | `/gifs/search` | GIF 검색 (외부 서비스 중계) | User |
| P1 | GET | `/stickers` | 스티커 목록 | User |
| P2 | GET | `/me/limits` | 업로드 한도 조회 | User |

## 9. 친구 · DM

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | POST | `/friend-requests` | [친구 요청·역방향 자동 수락](p0/room-friend-dm-file.md#post-friend-requests) (닉네임 + 식별번호) | User |
| P0 | GET | `/friend-requests` | 받은·보낸 요청 목록 | User |
| P0 | POST | `/friend-requests/{request_id}/accept` | 요청 수락 | 수신자 |
| P0 | POST | `/friend-requests/{request_id}/decline` | 요청 거절 | 수신자 |
| P0 | GET | `/friends` | 친구 목록 (지금 보이는 활동 상태 포함) | User |
| P0 | DELETE | `/friends/{user_id}` | 친구 삭제 | User |
| P0 | POST | `/rooms/{room_id}/friend-invites` | 친구를 현재 방으로 초대 | Participant (User) |
| P0 | GET | `/room-invites/{invite_id}/status` | [DM 초대 상태](general/chat.md#room-invite) · PP-42 경로 제안 | User |
| P0 | POST | `/room-invites/{invite_id}/resolve` | [DM 초대 코드 교환](general/chat.md#room-invite) · PP-42 경로 제안 | User |
| P0 | POST | `/dms` | 1:1·그룹 DM 생성 (1:1은 기존 대화 반환) | User |
| P0 | GET | `/dms` | 최근 DM 목록 | User |
| P0 | POST | `/dms/{channel_id}/hide` | DM 목록에서 숨기기 | DM 참여자 |
| P0 | GET | `/dms/{channel_id}` | DM 한 건 조회 | DM 참여자 |
| P0 | PATCH | `/dms/{channel_id}` | 그룹 이름 변경 | DM 참여자 |
| P0 | POST | `/dms/{channel_id}/members` | 그룹 참여자 추가 | DM 참여자 |
| P0 | DELETE | `/dms/{channel_id}/members/me` | 그룹에서 나가기 | DM 참여자 |
| P0 | GET | `/blocks` | 차단 목록 | User |
| P0 | PUT | `/blocks/{user_id}` | 차단 | User |
| P0 | DELETE | `/blocks/{user_id}` | 차단 해제 | User |

## 10. 개인 통화 · 화면 공유

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P0 | POST | `/dms/{channel_id}/call` | 1:1 음성 통화 발신 | DM 참여자 |
| P0 | POST | `/calls/{room_id}/accept` | 통화 수락 | 수신자 |
| P0 | POST | `/calls/{room_id}/decline` | 통화 거절 | 수신자 |
| P2 | GET | `/rooms/{room_id}/streams/{participant_id}/viewers` | 내 방송 시청자 목록 | 공유자 |
| P2 | DELETE | `/rooms/{room_id}/streams/{participant_id}/viewers/{viewer_id}` | 시청 권한 회수 | 공유자 |

## 11. 신고 · 제재

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P2 | POST | `/reports` | [신고 접수](#report-create) · 계정(음성 발언 포함), 메시지, 서버 | User |
| P2 | GET | `/servers/{server_id}/reports` | 신고 목록 조회 | 권한 |
| P2 | PATCH | `/reports/{report_id}` | 신고 처리 상태 변경 | 권한 |
| P2 | GET | `/servers/{server_id}/automod` | 자동 관리 규칙 조회 | 권한 |
| P2 | PUT | `/servers/{server_id}/automod` | 금지어, 도배, 스팸, 경고 규칙 설정 | 권한 |
| P2 | POST | `/channels/{channel_id}/messages/bulk-delete` | 메시지 일괄 삭제 | 권한 |
| P2 | PUT | `/servers/{server_id}/members/{user_id}/timeout` | 타임아웃 적용 | 권한 |
| P2 | DELETE | `/servers/{server_id}/members/{user_id}/timeout` | 타임아웃 해제 | 권한 |
| P2 | DELETE | `/servers/{server_id}/members/{user_id}` | 서버에서 강제 퇴장 | 권한 |
| P2 | GET | `/servers/{server_id}/bans` | 차단 목록 | 권한 |
| P2 | PUT | `/servers/{server_id}/bans/{user_id}` | 서버 차단 | 권한 |
| P2 | DELETE | `/servers/{server_id}/bans/{user_id}` | 서버 차단 해제 | 권한 |
| P2 | DELETE | `/servers/{server_id}/members/me` | 서버 나가기 | Member |
| P2 | GET | `/servers/{server_id}/audit-logs` | 감사 로그 조회 | 권한 |

<a id="report-create"></a>

### R116 회원 신고 접수 · PP-119

`POST /api/v1/reports`는 로그인 세션의 회원이 보낸 신고만 받는다. 통역 확인 요청(R046)과 별개다. [계정](../../contracts/report/user.request.json) · [채팅 작성자](../../contracts/report/author.request.json) · [음성방 참여자](../../contracts/report/voice-participant.request.json) · [음성방 회원](../../contracts/report/voice.request.json) · [서버](../../contracts/report/server.request.json) · [메시지](../../contracts/report/message.request.json)

| 필드 | 조건 |
|---|---|
| `expected_user_id` | 필수. 신고 창을 연 회원 ID를 문자열로 보낸다. 누락·null·공백·문자열이 아닌 값은 422다. 로그인 세션과 대조할 때만 사용한다. |
| `target_type` | 필수. `USER`는 본인 외의 회원, `SERVER`는 소속 서버, `MESSAGE`는 읽을 수 있는 채팅·DM 한 건이다. |
| `target_id` | 해당 회원, 서버 또는 메시지 ID. 음성방 참여자 ID를 보낼 때만 생략한다. |
| `target_participant_id` | `USER`의 `PARTY_VOICE` 또는 `SERVER_VOICE`에서만 `target_id` 대신 보낼 수 있다. 둘 다 보내거나 둘 다 빠지면 422다. 서버가 해당 방의 그 참여 이력과 신고자의 동석을 확인하고 회원 ID를 찾는다. 게스트·다른 방·동석하지 않은 참여자는 404, 본인은 422다. |
| `reason_code` | 아래 대상별 코드 한 개를 보낸다. |
| `description` | 선택 문자열. 유니코드 코드 포인트 500개까지 허용한다. `OTHER`이면 공백 외의 글자가 필요하다. |
| `context_type` | 계정의 기본값은 `PROFILE`이다. 서버 자체는 생략하거나 `SERVER`를 보낸다. 메시지에는 경로와 방·채널 ID를 보내지 않는다. |
| `context_room_id` | 계정 신고 중 `PARTY_VOICE`와 `SERVER_VOICE`일 때만 필수다. 두 회원의 방 참여 시간이 겹쳐야 한다. 서버 음성 채널은 방에서 채널과 서버를 찾고 읽기 권한도 확인한다. |
| `context_channel_id` | 계정 신고 중 `SERVER_CHAT`과 `DM`일 때만 필수다. 두 회원 모두 읽을 수 있는 해당 유형의 채널이어야 한다. |

| 대상 | 허용하는 사유 |
|---|---|
| USER | `ABUSIVE_LANGUAGE`, `HARASSMENT`, `HATE_SPEECH`, `SEXUAL_HARASSMENT`, `THREAT`, `IMPERSONATION`, `DISRUPTIVE_BEHAVIOR`, `OTHER` |
| SERVER | `ILLEGAL_ACTIVITY`, `HATE_SPEECH`, `SEXUAL_CONTENT`, `SCAM`, `INAPPROPRIATE_CONTENT`, `OTHER` |
| MESSAGE | `ABUSIVE_LANGUAGE`, `HATE_SPEECH`, `SEXUAL_CONTENT`, `SPAM`, `SCAM`, `PRIVACY_VIOLATION`, `THREAT`, `OTHER` |

- [201 응답](../../contracts/report/create.response.json)은 `report_id`와 접수 시각 `created_at`(UTC)만 반환한다. 신고자와 접수·만료 시각은 서버에서 정한다. 음성·자막은 수집하지 않는다.
- [공통 오류](overview.md#5-에러-코드) 중 미로그인·게스트는 401 `LOGIN_REQUIRED`, 정의되지 않은 필드, 잘못된 입력과 본인 계정 신고는 422 `INVALID_REQUEST`다. 없는 대상, 삭제된 글, 읽지 못하는 글, 확인할 수 없는 참여 관계는 404 `NOT_FOUND`로 통일한다.
- `expected_user_id`와 요청 시점의 세션 회원이 다르면 대상을 조회하거나 신고를 저장하지 않고 403 `FORBIDDEN`을 반환한다. 웹은 계정 변경을 알리고 이전 신고의 재전송을 막는다. 현재 계정에서 대상을 다시 선택해야 한다.
- 음성 신고는 참여자 번호로 보낸 경우에도 확인된 회원 번호로 집계한다. 같은 회원이 같은 계정 또는 서버를 같은 사유로 10분 안에 다시 신고하면 409 `REPORT_DUPLICATE`다. 같은 글은 사유를 바꿔도 기존 신고가 만료될 때까지 신고자당 한 번만 접수한다(중복 409). 다른 회원의 신고는 별도로 처리한다. 중복이 아닌 요청도 최근 60분에 이미 10건을 접수했다면 429 `TOO_MANY_REQUESTS`다. 정확히 10분·60분 전의 행은 각 계산에서 빠진다. 실패 요청은 횟수에 넣지 않는다.
- 메시지 신고는 원문, 작성자 ID, 채널과 서버, 발생 경로를 서버에서 확인한다. 클라이언트는 이 값을 지정할 수 없다. 삭제가 먼저 반영된 메시지는 404다. 신고가 먼저 접수되면 원본 메시지나 채널이 삭제돼도 해당 글 한 건의 원문과 작성자 ID를 신고 내역에 별도로 보관한다. 응답에는 이 정보를 싣지 않는다.
- 접수 후 90일(2,160시간)에 만료되고 매일 오전 3시(한국 시간)에 만료된 내역을 삭제한다. 같은 회원이 같은 글을 다시 신고하면 다음 정리 전이라도 이미 만료된 해당 신고를 지우고 새로 접수할 수 있다. 이때도 원본과 접근 권한을 다시 확인한다.
- [설계와 한계](../features/reports/design.md) · 운영자 조회와 처리 상태 변경(R117·R118)은 여전히 501이다.

### 상시 서버 제재 · PP-120

변경 요청에는 DELETE도 JSON 본문을 보낸다. `expected_user_id`는 화면을 연 회원 ID다. 실행자는 세션에서 결정한다. `request_id`는 조치마다 새로 발급하는 UUID로, 같은 서버·실행자가 같은 요청을 다시 보내면 이전 성공을 반환하고 새로 집행하지 않는다. 사유 `reason`은 최대 500자이며 요청 처리 이력에만 보관한다. 목록·알림으로 공개하지 않는다.

| ID와 요청 예시 | 입력과 처리 |
|---|---|
| [R122 타임아웃](../../contracts/member/timeout.request.json) | `duration_seconds`는 600, 3600, 86400, 604800 중 하나다. 재설정하면 현재 시각부터 새로 계산한다. 사유 선택. 화면에 타임아웃이 있었으면 그 `timeout_until`을 `expected_timeout_until`로 보내고, 없었으면 생략한다. |
| [R123 타임아웃 해제](../../contracts/member/clear-timeout.request.json) | 만료 전 제한을 해제한다. 명단에서 본 `timeout_until`을 `expected_timeout_until`로 보낸다(필수). |
| [R124 강퇴](../../contracts/member/kick.request.json) | 사유 선택. 멤버와 역할 배정을 삭제한다. 공개 서버에는 즉시, 비공개 서버에는 유효한 초대로 재가입할 수 있다. |
| [R126 차단](../../contracts/member/ban.request.json) | 공백이 아닌 사유 필수. 타임아웃을 종료하고 역할을 보존하되 접근과 역할 배정 변경을 막는다. |
| [R127 차단 해제](../../contracts/member/unban.request.json) | 공백이 아닌 사유 필수. 차단 목록에서 본 `banned_at`을 `expected_banned_at`으로 보낸다(필수). 현재 남은 역할의 범위만 다시 적용한다. |
| [R148 서버 나가기](../../contracts/member/leave.request.json) | 본인만 탈퇴한다. 소유자와 차단된 회원은 거절한다. 역할은 강퇴와 동일하게 삭제한다. |

성공은 변경 204(본문 없음), 조회 200이다. 미로그인은 401 `LOGIN_REQUIRED`, 세션 불일치나 권한 부족은 403 `FORBIDDEN`, 잘못된 입력은 422 `INVALID_REQUEST`다. 요청 ID를 다른 내용에 재사용하거나 상태가 맞지 않으면 409 `MODERATION_CONFLICT`다. R122·R123·R127은 `expected_timeout_until`·`expected_banned_at`이 현재 값과 다를 때도 409다. 그 사이 다른 운영자가 새로 건 제재를 풀거나 바꾸지 않으며, 웹은 재전송하지 않고 목록을 다시 읽는다. 이미 성공한 `request_id`를 다시 보내면 이 시각은 비교하지 않고 이전 성공을 반환한다. 차단 중 유효한 초대 가입(R062)은 403 `SERVER_BANNED`다. 통화 종료·마이크·통역·외부 감사 기록 전달은 미연동이다.

**R125 차단 목록**은 서버 소유자와 `moderate_members` 위임자만 조회한다. [응답 예시](../../contracts/member/bans.response.json)의 `server_id`는 경로와 같아야 한다. `items`는 차단 회원의 `user_id`, `nickname`, 네 자리 `tag`, UTC 시각 `banned_at`, 현재 요청자의 해제 가능 여부 `can_unban`을 담는다. 비공개 사유는 보내지 않는다. 회원이 없으면 빈 배열이다. 실행 시 서버가 권한과 대상의 현재 역할을 다시 확인한다.

타임아웃 중 강퇴되거나 스스로 나가도 같은 서버·회원의 기존 만료 시각은 유지된다. 다시 가입해도 만료 전에는 쓸 수 없다. 역할은 이전 가입에서 가져오지 않는다.

**채널 접근**은 R072와 같은 활성 회원을 기준으로 한다. 타임아웃은 종료 시각 전까지 읽기는 유지하며 쓰기 허용보다 우선한다. 만료 시 기존 채널 설정과 역할로 다시 판정한다. 차단·강퇴 후에는 서버 채팅 내역과 신규 메시지·알림을 전달하지 않는다. 다른 서버와 DM은 영향을 받지 않는다. 메시지 수정도 쓰기 권한을 먼저 확인한다. 타임아웃 중인 멤버는 해당 서버에서 반응 추가·취소와 고정·해제를 할 수 없다. 읽기 전용 공지에서는 타임아웃이 없으면 반응할 수 있다. 타임아웃 중 본인 글 삭제와 위임받은 삭제는 막지 않으며 제한 여부는 [미정](../features/server-moderation/design.md)이다. 답장·첨부는 전송 권한을 먼저 확인한다.

## 12. AI 에이전트

1/6 필수 음성 명령은 팀원별 음량 조절, 원음 청취 전환, 방 코드 조회, 방 전용 용어 교정이다. 호출과 확인은 내부 HTTP 및 WebSocket을 사용한다. 아래 표는 브라우저 REST 경로만 센다. 음성 명령의 처리는 §14와 AI 인터페이스 §5·7을 따른다.

| 우선순위 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| P1 | POST | `/agent/messages` | 입력창·슬래시 명령 요청. 방 밖에서도 가능. 결과는 `agent.reply` | User / Participant |
| P2 | POST | `/rooms/{room_id}/transcripts` | 대화 기록 시작 (전원 동의 필요) | Host |
| P2 | DELETE | `/rooms/{room_id}/transcripts/current` | 기록 중지·삭제 | Participant |
| P2 | POST | `/bots` | 봇 등록, 토큰 발급 | User |
| P2 | POST | `/bots/{bot_id}/token` | 봇 토큰 재발급 | 봇 소유자 |
| P2 | PUT | `/servers/{server_id}/bots/{bot_id}` | 서버에 봇 추가, 권한 범위 지정 | 권한 |
| P2 | DELETE | `/servers/{server_id}/bots/{bot_id}` | 서버에서 봇 제거 | 권한 |

## 13. 함께 쓰는 형식

여러 API와 화면이 함께 쓰는 값. 바꾸려면 담당자끼리 합의 필요.

필드별 타입, 필수 여부, 설명은 [P0 요청·응답 초안](p0/README.md)의 "3. 공통 객체"에 정리했다(팀 검토 전).

### 입장

`POST /rooms`, `POST /invites/{code}/join`, `POST /channels/{channel_id}/join`, `POST /dms/{channel_id}/call`, `POST /calls/{room_id}/accept` 공용.

요청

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

응답

```json
{
  "room_id": "r_7",
  "participant_id": "p_1",
  "room_token": "...",
  "livekit_token": "..."
}
```

- 세 동의 필드는 모두 보낸다. 누락 또는 `null`은 `422 INVALID_REQUEST`다. 통화 중 음성 사용과 실시간 AI 통역 처리에 동의하지 않으면(`ai_processing: false`) `422 CONSENT_REQUIRED`를 반환한다.
- 회원이 계정에서 AI 처리 동의를 껐으면 요청 본문이 `true`여도 `422 CONSENT_REQUIRED`다. 다시 동의를 받아 `PATCH /me`로 켠 뒤 입장한다. 계정 동의를 받은 적이 없으면(`null`) 요청 본문으로 판정한다.
- 회원이 `POST /rooms`나 `POST /invites/{code}/join`으로 입장하면 `speak_lang`과 `listen_lang`을 마지막 언어로 계정에 저장한다.
- 회원이 다른 기기에서 방에 참여 중이면 `409 IN_ROOM_ON_OTHER_DEVICE`로 거절한다.
- `voice_sample: false`여도 기본 음성으로 입장한다. 클라이언트는 `voice_sample_id`를 생략하고 서버는 함께 받은 ID도 무시한다. 샘플 조회나 복제를 시작하지 않는다. [기본 음성 초대 입장 예시](../../contracts/room.invite.default-voice.request.json)
- `transcript`는 대화 기록 저장 동의다. 거절해도(`false`) 입장할 수 있고 대화 기록은 저장하지 않는다.
- `voice_sample: true`여도 샘플 ID가 없으면 기본 음성을 사용한다. 방 생성과 초대 입장은 아직 샘플 연결을 지원하지 않아, `voice_sample: true`와 샘플 ID를 함께 보내면 `422 VOICE_SAMPLE_INVALID`로 거절한다. 입장한 뒤 [목소리 연결 요청](voice-sample.md)으로 연결한다.
- `POST /rooms`와 `POST /invites/{code}/join`은 `nickname`, `notice_version`(`"room-entry-v6"`), `terms_accepted`(`true`)도 전송. [생성 예시](../../contracts/room/create.request.json)
- `POST /rooms`는 방 정보(`name`, `game`, `map`, `capacity`, `visibility`)를 함께 보내고, 응답에 `invite_url` 추가

### 초대 코드와 공개 파티

- **12/30 필수**　방 생성 후 방장이 `POST /rooms/r_7/invite-code`를 빈 본문으로 요청한다. 응답 예시는 `{"room_code":"042731"}`이다. 앞자리 0을 보존하는 문자열을 쓴다. 재발급 시 기존 6자리 코드는 만료되며 링크 코드는 유지한다.
- **1/6 필수**　로그인한 사용자가 `GET /rooms?game=pubg&lang=ko`로 빈자리가 있는 공개 파티를 조회한다. 목록에는 링크 코드를 넣는다.
- 두 코드 모두 `POST /invites/{code}/join`으로 입장한다. 입장 시 권한과 정원을 다시 검사한다. 만석은 `409 ROOM_FULL`, 만료된 초대는 `410 INVITE_EXPIRED`다. `visibility`를 public에서 private으로 바꾸면 목록에서만 숨기고 기존 초대는 유지한다.
- **회원을 내보내면** 방이 끝날 때까지 같은 계정의 초대 조회와 입장 요청을 모두 `403 ROOM_REENTRY_DENIED`로 거절한다. 기존 초대는 유지한다. 로그아웃 후에는 같은 사람인지 식별할 수 없어 유효한 기존 링크나 6자리 코드로 게스트 입장이 가능하다.
- **게스트를 내보내면** 초대 링크와 이미 발급한 6자리 코드를 모두 교체한다. 기존 초대를 받은 다른 사람도 새 초대가 필요하다. 새 초대를 받은 게스트는 다시 입장할 수 있다.
- 내보낸 사람의 `room_token`을 무효로 하고 LiveKit 연결도 끊는다. 방에는 `participant.left`(`reason: removed`)로 알린다.
- 정원 확인과 입장은 한 번에 처리해, 동시에 들어와도 정원을 넘지 않게 한다.
- 공개 파티에 입장해도 상시 서버에는 자동 가입되지 않는다. 서버는 [공개 서버 검색](#public-servers)으로 따로 가입한다.
- P1에서 `POST /rooms`에 `server_id`(생략 가능)를, 목록 항목에 `server`(`server_id`, `name`, `official`)를 추가한다. 그 서버의 멤버만 지정할 수 있고 비공개 서버는 지정할 수 없다.
- 이름 구분: `invite_code`는 방을 만들 때 발급하는 링크 코드, `room_code`는 6자리 코드다.

`GET /rooms` 응답의 항목

```json
{
  "name": "에란겔 스쿼드",
  "game": "pubg",
  "map": "erangel",
  "participants": 3,
  "capacity": 4,
  "langs": ["ko", "en"],
  "invite_code": "k7Qx2m"
}
```

### 파일과 목소리 등록

브라우저는 Spring Boot에 JSON으로 메타데이터를 보내고, 받은 서명 URL로 파일 본문을 S3에 직접 전송한다.

**필드와 완료 확인 절차 제안**

`POST /voice-samples` 요청

```json
{
  "file_name": "voice.webm",
  "content_type": "audio/webm",
  "size_bytes": 48000
}
```

응답

```json
{
  "voice_sample_id": "vs_123",
  "upload_url": "…",
  "expires_at": "2026-12-24T12:05:00Z"
}
```

- `POST /files`도 같은 형식이며 `voice_sample_id` 대신 `file_id`를 반환한다.
- `expires_at`은 업로드 주소가 만료되는 시각이다.
- ID 발급만으로 업로드가 완료되지는 않는다. 서명된 방식으로 업로드 후 입장·메시지 첨부 시 서버가 소유자와 객체 존재 여부 및 크기를 확인한다. 미완료 파일은 사용하지 않는다.
- 만료 시간, 게스트 식별과 검증 실패 응답은 통합 전에 정한다.
- 첨부 파일은 검사를 통과한 뒤에만 내려받을 수 있음
- 용량이 한도를 넘으면 주소를 발급하지 않고 `FILE_TOO_LARGE`

### 방 상태

`GET /rooms/{room_id}` 응답. 재접속했을 때 화면을 다시 맞추는 기준. `my_settings`는 사용자 선택이다. 아래 `interpretation_status`와 본인 전용 `voice_clone_status`는 실행 상태를 복원하기 위한 **응답 제안**이다. 입장 직후와 재연결 시 조회한다. 장애 중에는 원음 자동 전환을 유지하고 복구 후 이전 청취 설정으로 돌아간다. 등록한 샘플이 없으면 복제 상태는 null로 둔다. 필드 값은 WebSocket §2와 맞춘다.

```json
{
  "room": {
    "name": "배그 듀오",
    "game": "pubg",
    "map": null,
    "capacity": 2,
    "visibility": "private",
    "host_participant_id": "p_1",
    "permissions": {
      "room_code_view": "host",
      "glossary_edit": "all"
    }
  },
  "invite": {
    "invite_url": "https://.../i/k7Qx2m",
    "room_code": "482913"
  },
  "participants": [
    {
      "participant_id": "p_1",
      "number": 1,
      "nickname": "민수",
      "speak_lang": "ko"
    }
  ],
  "my_participant_id": "p_1",
  "my_session_version": 0,
  "my_consents": { "ai_processing": true, "voice_sample": true, "transcript": false },
  "my_settings": {
    "speak_lang": "ko",
    "listen_lang": "ko",
    "interpretation_on": true,
    "voice_clone_on": true
  },
  "interpretation_status": {
    "state": "failed",
    "stage": "worker"
  },
  "voice_clone_status": {
    "voice_sample_id": "vs_123",
    "state": "ready",
    "attempt": 1,
    "reason": null
  }
}
```

- `number`는 "2번 소리 줄여 줘"처럼 말로 부를 때 쓰는 번호
- `permissions`는 방의 권한 범위. 값은 `host`(방장만) 또는 `all`(참여자 모두). 기본값은 예시와 같고, 방장이 바꾸는 기능은 P1. 권한이 없으면 `FORBIDDEN`
- `invite`는 `room_code_view` 권한이 있는 사람에게만 포함. 기본은 방장. `room_code`는 지금 쓸 수 있는 6자리 코드이며, 발급 전이면 `null`. 음성 명령의 방 코드 조회도 같은 값을 사용

### 용어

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

- `source_lang`이 같고 띄어쓰기와 대소문자를 무시한 `source_text`가 같으면 같은 용어. 다시 등록하면 보낸 언어의 표현만 덮어씀
- `source_text`와 언어별 표현은 100자, `meaning`은 200자까지
- `meaning`은 생략 가능. 언어별 표현을 직접 입력한 경우. 이미 있는 용어면 생략할 때 전에 쓴 뜻을 남기고, 빈 글자를 보내면 지움
- 화면에서 본 기존 표현을 `old_translations`로 보내면, 그사이 바뀐 경우 `TERM_CONFLICT`
- 화면에서 보던 방의 게임을 `game`으로 보내면, 그사이 방장이 게임을 바꾼 경우 `ROOM_GAME_CHANGED`

`POST /rooms/{room_id}/glossary/preview` 요청

```json
{
  "source_text": "개피",
  "source_lang": "ko",
  "meaning": "체력이 거의 없음"
}
```

응답. `old_translations`는 지금 적용 중인 표현이며, 없으면 빈 값. `old_meaning`은 이 방에서 적은 뜻이며, 없으면 `null`. 변환에 실패하면 `AI_FAILED`이고 직접 입력으로 등록 가능. 번역은 한 언어로만 만든다. `target_lang`을 보내면 그 언어, 생략하면 한국어 원문은 영어, 그 밖의 원문은 한국어다.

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

### 미등록 게임 초안 (P1)

`POST /games/drafts` 요청

```json
{
  "name": "새 게임 이름",
  "lang": "ko"
}
```

응답. 방장이 확인하고 고친 뒤 `POST /rooms`에 `game_draft`로 전송.

```json
{
  "draft_id": "gd_1",
  "packs": ["COMMON", "FPS_CORE"],
  "terms": [
    {
      "source_text": "궁",
      "source_lang": "ko",
      "meaning": "가장 강한 기술",
      "translations": {
        "en": "ult"
      }
    }
  ]
}
```

- AI가 실패하거나 늦으면 `packs`는 `["COMMON"]`, `terms`는 빈 배열. 방은 그대로 열 수 있음
- 이미 등록된 게임의 다른 이름이면 새로 만들지 않고 `game` 값을 돌려줌
- 확정한 초안은 이 방에만 적용. 공용 용어집에는 자동으로 넣지 않음

### 메시지

일반 메시지 예시다. [1:1 파티 초대](general/chat.md#room-invite)에는 `message_type`과 `room_invite`가 추가된다.

```json
{
  "message_id": "m_1",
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
  "created_at": "2026-12-22T12:00:00Z"
}
```

### 사용자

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

`has_password`는 내 정보에만 포함. `account_type`(`personal`, `business`)은 DB에만 있고, 쓰는 화면이 생기면 추가.

## 14. REST API가 없는 기능

클라이언트, LiveKit, Python 워커가 처리하는 기능.

| 우선순위 | 분류 | 기능 | 처리 위치 |
|---|---|---|---|
| P0 | 인증 · 계정 | 화면 언어 | 클라이언트 |
| P0 | 파티방 · 초대 | 마이크 권한 | 클라이언트 |
| P0 | 파티방 · 초대 | 마이크 테스트 | 클라이언트, `/voice-samples`로 URL 발급 후 S3 직송 |
| P0 | 파티방 · 초대 | 출력 테스트 | 클라이언트 |
| P0 | 통화 · 통역 설정 | 현재 화자 표시 | LiveKit SDK |
| P0 | 통화 · 통역 설정 | 내 마이크 음소거 | LiveKit SDK |
| P0 | 통화 · 통역 설정 | 듣기 끄기·켜기 | 클라이언트 |
| P0 | 통화 · 통역 설정 | 팀원별 음량·음소거 | 클라이언트, 음성 명령은 `client.command` |
| P0 | 통화 · 통역 설정 | 통역 장애 알림, 원음 자동 전환 | WebSocket `interpretation.status`, 원음 재생은 클라이언트 |
| P0 | 통화 · 통역 설정 | 동일 언어 원음 직통 | Python 워커는 번역 생략, 클라이언트는 원음 재생. 언어가 다르면 원음은 기본으로 끔 |
| P0 | 통화 · 통역 설정 | 화자별 음성 인식 | Python 워커 |
| P0 | 통화 · 통역 설정 | 발화 종료 판단 | Python 워커 |
| P0 | 통화 · 통역 설정 | 청자별 번역 | Python 워커 |
| P0 | 통화 · 통역 설정 | 번역 음성 합성 | Python 워커 |
| P0 | 통화 · 통역 설정 | 동시 발화 분리 | Python 워커 |
| P0 | 통화 · 통역 설정 | 재생 순서 관리 | Python 워커가 순서·취소 결정. 클라이언트는 취소·재접속 시 이전 재생 버퍼 정리 |
| P0 | 통화 · 통역 설정 | 긴급 지시 우선 재생 | Python 워커 |
| P0 | 통화 · 통역 설정 | 실패 원인 기록 | 워커가 `quality.recorded`를 `POST /internal/ai-events`로 전달. Spring Boot가 `event_id`로 중복을 제거해 PostgreSQL에 저장 |
| P0 | 용어집 | 문맥에 맞춘 번역 | Python 워커 |
| P0 | 채팅 · 파일 | 텍스트·코드 서식 | 클라이언트 |
| P1 | 파티방 · 초대 | 입출력 장치 선택 | 클라이언트 |
| P1 | 파티방 · 초대 | 입출력 음량 | 클라이언트 |
| P1 | 파티방 · 초대 | 입력 감도 조절 | 클라이언트 |
| P1 | 파티방 · 초대 | 장치 설정 저장 | 클라이언트 (기기마다 다른 값) |
| P1 | 통화 · 통역 설정 | 화자별 자막 | LiveKit DataChannel |
| P1 | 채팅 · 파일 | 링크 미리보기 | Spring Boot가 생성해 `message.updated`로 전달 |
| P1 | 개인 통화 · 화면 공유 | 화면·앱 공유 | LiveKit SDK |
| P1 | 개인 통화 · 화면 공유 | 방송 시청 | LiveKit SDK |
| P1 | 파티방 · 초대 | 잡음 제거 | 클라이언트 |
| P1 | 파티방 · 초대 | 입장 오류 안내 | 공통 에러 코드 |
| P1 | 통화 · 통역 설정 | 원음·번역음 비율 조절 | 클라이언트 |
| P1 | 통화 · 통역 설정 | 마이크 전송 방식 | 클라이언트 |
| P2 | 인증 · 계정 | 데스크톱 앱 | 클라이언트 |
| P2 | 인증 · 계정 | 게임 오버레이 | 클라이언트 |
| P2 | 통화 · 통역 설정 | 지연된 음성 생략 | Python 워커 |
| P2 | 용어집 | 반복 은어 후보 카드 | WebSocket `glossary.candidate`, 등록은 용어 등록 API |
| P2 | 개인 통화 · 화면 공유 | 게임 스트리밍 | LiveKit SDK |
| P2 | 신고 · 제재 | 음성 유해 표현 탐지 | Python 워커 |
| P2 | 신고 · 제재 | 전술 정보 보존 | Python 워커 |
| P2 | 신고 · 제재 | 민감한 미디어 필터 | Spring Boot 비동기 작업, 표시 여부는 `/me/settings` |
| P2 | 신고 · 제재 | 의심스러운 DM 경고 | 메시지 응답의 경고 표시 값 |
| P2 | 개인 통화 · 화면 공유 | 영상 통화 | LiveKit SDK (통화 API 공용) |
| P2 | 개인 통화 · 화면 공유 | 카메라 설정 | 클라이언트 |
| P0 | AI 에이전트 | 비공개 음성 호출과 확인 | Python 워커 → Spring Boot `POST /internal/voice-commands`. 명령은 팀 통역음과 자막에 내보내지 않음. 원음은 막지 않음 |
| P0 | AI 에이전트 | 팀원별 음량·원음 청취 | 요청자에게만 `client.command` 전달. 해당 기기가 실행 후 결과 회신 |
| P0 | AI 에이전트 | 방 코드 조회·방 용어 교정 | 코드 조회는 재발급 없이 본인에게만 응답. 용어 교정은 권한 검사와 승인 후 이 방에만 반영 |
| P1 | AI 에이전트 | 방 생성 명령 | 확인 후 기존 방 생성 로직 실행 |
| P1 | AI 에이전트 | 팀원 음소거 명령 | 클라이언트, WebSocket `client.command` |
| P2 | AI 에이전트 | 관리자 명령 | 기존 API와 같은 서비스 로직 |
| P2 | AI 에이전트 | 기록 기반 질의응답 | Spring Boot의 에이전트 모듈 |
| P3 | AI 에이전트 | 플러그인·스킬 | Spring Boot의 명령 등록 구조. 관리 API는 범위에 없음 |

## 15. 미정 및 검토 사항

**인증 · 계정**

- 로그인 유지 방식은 서버 세션과 쿠키로 정했다. [Google 로그인 설계](../features/login/design.md)
- 로그인·인증번호 횟수 제한, 메일 발송 서비스(AWS SES), 같은 이메일의 계정 처리는 정했다. [이메일 로그인 설계](../features/login/email.md)

**파티방 · 초대**

- [임시방 복귀](p0/room-friend-dm-file.md#임시방-복귀)의 유예 정책을 다른 방 유형에 적용할 범위
- 입장 전 게스트 식별 방법과 녹음 소유자 확인
- 초대 링크 만료 기준
- LiveKit 이벤트 유실 시 빈 방 정리 방법
- 공개 파티 목록 갱신 시점: 화면을 열 때 다시 조회 / 실시간 갱신
- [임시방 승계](p0/room-friend-dm-file.md#delete-roomsroom_idparticipantsme)와 별개로 상시 서버의 소유권 이전 규칙
- 반복 입장·도배와 6자리 코드 대입 시도를 막는 기준
- 게스트를 내보낸 방장에게 새 코드를 알리는 방법. `GET /rooms/{room_id}`를 다시 조회하는 방식 제안

**통화 · 통역 설정**

- 입장하지 않은 사용자의 녹음 보관 기간, 목소리 특징값 저장 위치
- 목소리 복제 재시도 5회 정책의 팀 확정
- 실제 재생 시각은 워커가 [LiveKit RPC](livekit-audio.md#playback-rpc)로 물어 `playback.recorded`로 저장한다. 시계 보정과 누락 처리는 [PP-25](../features/PP-25.md)에 있다.

**용어집**

- 용어를 등록한 뒤 새 언어를 쓰는 사람이 들어왔을 때 그 언어의 표현을 채우는 시점

**서버 · 채널**

- 서버 삭제 정책은 별도 결정한다. 서버 나가기는 11장 R148을 따른다.
- P0 권한은 Owner와 Member 2단계로 시작 (역할은 P1)
- 게임사 계정인지 확인하는 절차. 지금은 운영자가 확인하고 [DB에서 직접 변경](../architecture/server-channels.md#pp-106)

**멤버 · 역할**

- 자기보다 높은 역할은 수정·부여 불가

**채팅 · 파일**

- DM과 서버 채널의 메시지 API 공용 사용
- 재전송 시 중복 저장 방지 (`client_message_id`)
- 번역 결과 저장 위치와 메시지 수정 시 무효화
- S3 서명 URL의 유효 시간, 허용 파일 형식과 용량 한도
- 업로드만 하고 쓰지 않은 파일의 정리 시점
- 첨부 파일 검사 도구와 검사 중 화면 표시
- Markdown 렌더링 시 HTML 실행 차단 (XSS)
- 링크 미리보기 요청이 내부망에 접근하지 못하게 차단 (SSRF)
- 안 읽은 메시지 표시가 기능 목록에 없음

**친구 · DM**

- 차단 사실을 상대에게 노출하지 않는 응답 설계
- 친구가 아닌 사용자의 DM 허용 범위

**개인 통화 · 화면 공유**

- 통화 종료는 방 퇴장 API와 공용
- 무응답 종료 시간, 통화 중 수신 처리

**신고 · 제재**

- [계정 신고](#report-create)에 음성 발언의 발생 경로를 기록한다. 음성과 인식 결과를 수집하지 않는다. 메시지 신고의 [원문 보관 기준](#report-create)과 별개로 운영자 검토 절차는 미정이다.
- 모든 제재는 감사 로그에 기록

**AI 에이전트**

- 에이전트 명령은 기존 API와 같은 서비스 로직·권한 검사를 사용
- 허용 목록에 등록한 기능만 호출 가능 (인증, 비밀번호, 토큰, 파일 업로드 제외)
- 방 전체에 영향을 주는 명령은 실행 전 사용자 확인

- [P0 요청·응답 초안 (팀 검토 전)](p0/README.md)
