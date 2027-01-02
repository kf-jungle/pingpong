# PingPong API 연동표

[지호](#지호) · [상철](#상철) · [소희](#소희) · [영민](#영민) · [실시간 이벤트](#실시간-이벤트) · [서비스 간 연결](#서비스-간-연결) · [화면 ID](wireframe.md)

## 체크 방법

- 첫 칸의 `X`를 영문 대문자 `O`로 바꾸고 같은 행의 마지막 칸에 PR 번호 또는 검증한 날짜와 결과를 남긴다. 연동이 깨지면 다시 `X`로 돌리고 원인을 적는다.
- `X`는 미연동 또는 미검증이다. 시안, 타입, Mock, 서버 단독 응답은 여기에 해당한다. `O`는 실제 송수신 양쪽을 연결해 정상 결과와 관련 실패 처리를 확인한 상태다. 화면에서 호출하지 않는 콜백과 웹훅은 해당 서비스 사이에서 검증한다.
- REST는 공통 접두사 `/api/v1`을 생략했다. ID는 행을 옮겨도 유지한다. 화면은 대표 진입점이며 API마다 별도 화면을 만들 필요는 없다. 개발 서버의 `/dev/api`에서 이 파일을 읽어 집계한다.
- P0는 개인 역할표의 메서드와 경로를 대조했다. P1·P2는 각자 담당 영역에 맞춘 **배정 제안**이다. WebSocket 연결은 소희가 담당하며 이벤트별 담당은 내용 기준으로 제안했다. 명세 v0.10은 검토 중이며 특히 이벤트의 data 필드는 변경될 수 있다.

| 담당 | P0 | P1 | P2 | 합계 |
|---|---:|---:|---:|---:|
| [지호](#지호) | 27 | 8 | 3 | 38 |
| [상철](#상철) | 19 | 20 | 6 | 45 |
| [소희](#소희) | 13 | 8 | 3 | 24 |
| [영민](#영민) | 23 | 10 | 11 | 44 |
| REST 전체 | 82 | 46 | 23 | 151 |

## 함께 확인할 흐름

| 범위 | 연동 ID | 실제 확인할 결과 |
|---|---|---|
| 방 생성부터 입장 | R022 → R032 → R025 → R026 → R030 | 일회성 파티는 서버 가입 없이 초대로 입장한다. `invite_code`와 `room_code`를 분리하고 입력 코드의 앞자리 0을 보존한다. 재발급하면 기존 입력 코드만 만료된다. |
| 동의·목소리 | R029 · R036 → D04 → W07 · R037 | 선택 등록을 건너뛰거나 복제에 실패해도 기본 음성으로 통화를 계속한다. |
| 장애와 퇴장 | W06 → R024 · R035 → R028 | 원음 자동 전환 뒤 이전 청취 설정 복원. 재접속 시 밀린 음성을 버리고 마지막 사람이 나가면 일회성 초대를 폐기한다. |
| 메시지 | R079 · R080 → W12 → R083 | 같은 client_message_id가 두 번 표시되지 않고, DM과 채널별 번역을 확인한다. |
| 교정 | R046 → W08 → R045 → R044 → R043 → W05 | 화자에게만 요청이 보이고 수정한 뜻은 다음 발화부터 그 방에 적용된다. |
| 비공개 음성 명령 | I02 · W27~W31 | 음량, 원음, 코드 조회, 방 용어 교정을 검증한다. 공용 변경은 승인 뒤 실행한다. |

12/30 시연에는 게스트 방 생성을 임시 허용하고 1/6부터 회원만 생성한다는 역할표의 예외를 별도로 확인한다. 공개 파티와 서버 초대는 입장 경로가 다르다.

## 지호

| 연동 | ID | 우선 | 메서드와 경로 | 대표 화면 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|---|
| X | R001 | P0 | `GET /auth/google` | `login` | Google OAuth 시작 (302) | — |
| X | R002 | P0 | `GET /auth/google/callback` | `login` | Google 로그인 복귀, 처음 온 사람은 가입 화면으로 이동 | — |
| X | R003 | P0 | `POST /auth/email/code` | `login-code`, `password` | 인증번호 발송 (가입, 비밀번호 찾기) | — |
| X | R004 | P0 | `POST /auth/signup` | `profile-setup` | 이메일 가입 | — |
| X | R005 | P0 | `POST /auth/password/login` | `login` | 이메일·비밀번호 로그인 | — |
| X | R006 | P0 | `POST /auth/password/reset` | `password` | 인증번호로 새 비밀번호 설정 | — |
| X | R007 | P0 | `POST /auth/logout` | `set-account` | 이 기기만 로그아웃하고 참여 중인 방에서 퇴장 | — |
| X | R008 | P0 | `GET /me` | `set-profile` | 내 정보 조회 | — |
| X | R009 | P0 | `PATCH /me` | `set-profile` | 닉네임·마지막 언어·AI 처리 동의·활동 상태 수정 (사진은 아직 422) | — |
| X | R010 | P0 | `PUT /me/password` | `set-account` | 비밀번호 변경 | — |
| X | R030 | P0 | `POST /webhooks/livekit` | 웹훅 | LiveKit 서버 웹훅 입퇴장 반영 | PP-20 웹훅에서 PP-24 단절 검사로 전달하는 연동 확인 필요 |
| X | R034 | P0 | `PATCH /rooms/{room_id}/participants/me/settings` | `set-translate` | 발화·수신 언어 및 통역 변경 | — |
| O | R035 | P0 | `POST /rooms/{room_id}/livekit-token` | `call-reconnect` | LiveKit 토큰 재발급 | [12/27 로컬](room-entry.md) 입장 10분 30초 뒤 새 토큰으로 통화 연결, 서버 오류(모의 503) 뒤 재시도, 무효한 방 토큰 거절 안내 |
| O | R038 | P0 | `GET /rooms/{room_id}/metrics` | `round-report` | 이 방의 통역 지연 조회 | 2027-01-02 로컬 서버·DB·실제 워커(가짜 인식·번역)로 통화한 뒤 화면과 DB 값이 같음. 화면은 개발 서버의 방 설정에만 있음. 배포 환경은 미검증 |
| O | R105 | P0 | `POST /dms` | `dm-group` | 1:1·그룹 DM 생성 (1:1은 기존 대화 반환) | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 1:1 재사용과 그룹 생성, 차단 중 거절 |
| O | R106 | P0 | `GET /dms` | `dm` | 최근 DM 목록 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 첫 글 전 숨김, 마지막 글 순서, 숨긴 대화 다시 표시 |
| O | R107 | P0 | `POST /dms/{channel_id}/hide` | `dm` | DM 목록에서 숨기기 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 숨긴 뒤 내 목록에서만 빠짐 |
| O | R143 | P0 | `GET /dms/{channel_id}` | `dm` | DM 한 건 조회 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 제목 표시와 비참여자 거절 |
| O | R144 | P0 | `PATCH /dms/{channel_id}` | `dm` | 그룹 이름 변경 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 이름 변경·삭제가 다른 참여자의 열린 화면에 반영 |
| O | R145 | P0 | `POST /dms/{channel_id}/members` | `dm` | 그룹 참여자 추가 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 추가한 친구가 지난 글부터 읽고 씀 |
| O | R146 | P0 | `DELETE /dms/{channel_id}/members/me` | `dm` | 그룹에서 나가기 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 나간 뒤 읽기 거절, 마지막 두 사람의 동시 나가기 |
| O | R108 | P0 | `GET /blocks` | `set-privacy` | 차단 목록 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 차단 목록 표시 |
| O | R109 | P0 | `PUT /blocks/{user_id}` | `profile-card` | 차단 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 취소하면 요청 없음, 차단 뒤 양쪽 전송 거절 |
| O | R110 | P0 | `DELETE /blocks/{user_id}` | `set-privacy` | 차단 해제 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 해제 직후 전송 재개 |
| X | R111 | P0 | `POST /dms/{channel_id}/call` | `dm-call` | 1:1 음성 통화 발신 | — |
| X | R112 | P0 | `POST /calls/{room_id}/accept` | `dm-call` | 통화 수락 | — |
| X | R113 | P0 | `POST /calls/{room_id}/decline` | `dm-call` | 통화 거절 | — |
| X | R011 | P1 | `GET /users/{user_id}` | `profile-card` | 다른 사용자 프로필 조회 | — |
| X | R012 | P1 | `PATCH /servers/{server_id}/members/me` | `set-server-profile` | 서버별 닉네임·프로필 수정 | — |
| X | R013 | P1 | `GET /me/privacy` | `set-privacy` | 개인정보·수신 범위 조회 | — |
| X | R014 | P1 | `PATCH /me/privacy` | `set-privacy` | DM·친구 요청 수신 범위 수정 | — |
| X | R015 | P1 | `GET /me/sessions` | `set-account` | 로그인 기기·세션 목록 | — |
| X | R016 | P1 | `DELETE /me/sessions/{session_id}` | `set-account` | 세션 종료 | — |
| X | R017 | P1 | `GET /me/settings` | `set-display` | 개인 설정 조회 (기기 간 동기화) | — |
| X | R018 | P1 | `PATCH /me/settings` | `set-keys` | 테마, 글자 크기, 단축키, 화면 공유 기본값 저장 | — |
| X | R114 | P2 | `GET /rooms/{room_id}/streams/{participant_id}/viewers` | `watch` | 내 방송 시청자 목록 | — |
| X | R115 | P2 | `DELETE /rooms/{room_id}/streams/{participant_id}/viewers/{viewer_id}` | `watch` | 시청 권한 회수 | — |
| X | R128 | P2 | `GET /servers/{server_id}/audit-logs` | `audit` | 감사 로그 조회 | — |

## 상철

| 연동 | ID | 우선 | 메서드와 경로 | 대표 화면 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|---|
| X | R021 | P0 | `POST /rooms/draft` | `home` | 자연어 입력으로 방 설정 초안 받기 | — |
| X | R027 | P0 | `POST /rooms/{room_id}/invite-message` | `party-invite` | 고른 언어와 말투로 초대 문구 만들기 | — |
| X | R040 | P0 | `GET /games` | `home` | 지원 게임·맵 목록 | — |
| O | R041 | P0 | `GET /glossary` | `glossary` | 게임의 기본 용어 목록 (game, map) | [12/30 로컬](features/PP-56.md#7-검증-결과-및-남은-한계) 로그인 없이 배틀그라운드 용어 80개를 읽어 목록과 찾기에 표시, `game` 누락 시 422 |
| O | R042 | P0 | `GET /rooms/{room_id}/glossary` | `glossary` | 방 용어 목록 | [12/30 로컬](features/PP-56.md#7-검증-결과-및-남은-한계) 방 토큰으로 조회, 다른 요청이 고치면 알림을 받아 다시 읽음 |
| O | R043 | P0 | `POST /rooms/{room_id}/glossary` | `glossary` | 방 용어 등록·교정 및 버전 갱신 | [12/30 로컬](features/PP-56.md#7-검증-결과-및-남은-한계) 기본 용어 교정, 먼저 고친 사람이 있으면 409와 지금 번역 표시 후 다시 저장. 워커 적용은 미검증 |
| X | R044 | P0 | `POST /rooms/{room_id}/glossary/preview` | `call-fix` | 저장 전 의미 변환 미리보기 | — |
| O | R052 | P0 | `POST /servers` | `server-create` | 서버 생성 | 12/31 로컬 Chromium·Spring·PostgreSQL, 시험용 세션으로 커뮤니티 템플릿 서버 생성. 두 번 눌러도 하나만 생성 |
| O | R053 | P0 | `GET /servers` | `home` | 내 서버 목록 | 12/31 로컬 Chromium·Spring·PostgreSQL, 시험용 세션으로 소유자와 멤버의 목록 확인. 실패 후 다시 시도는 화면 테스트로 확인 |
| O | R054 | P0 | `GET /servers/{server_id}` | `channel-text` | 서버·카테고리·채널·멤버 조회 | 12/31 로컬 Chromium·Spring·PostgreSQL, 시험용 세션으로 채널 순서, 새로고침 후 같은 채널, 멤버에게 추가 버튼 숨김 확인 |
| O | R055 | P0 | `POST /servers/{server_id}/categories` | `server-options` | 카테고리 생성 | 12/31 로컬 Chromium·Spring·PostgreSQL, 시험용 세션으로 카테고리를 추가하고 목록 갱신 확인. 소유자가 아니면 403은 서버 시험으로 확인 |
| O | R056 | P0 | `POST /servers/{server_id}/channels` | `channel-create` | 채널 유형에 맞게 생성 | 12/31 로컬 Chromium·Spring·PostgreSQL, 시험용 세션으로 글 채널을 추가하고 목록 갱신 확인 |
| X | R057 | P0 | `POST /channels/{channel_id}/join` | `channel-voice` | 음성 채널 입장 | — |
| O | R058 | P0 | `POST /servers/{server_id}/invites` | `server-invites` | 서버 초대 링크 생성 | 12/31 로컬 Chromium·Spring·PostgreSQL, 두 회원으로 만들기와 앞 링크 만료 확인 |
| O | R059 | P0 | `GET /servers/{server_id}/invites` | `server-invites` | 유효한 초대 목록 | 12/31 로컬 Chromium·Spring·PostgreSQL, 두 회원으로 초대 권한이 있는 회원의 목록, 일반 멤버 403 확인 |
| O | R060 | P0 | `DELETE /servers/{server_id}/invites/{code}` | `server-invites` | 초대 만료 | 12/31 로컬 Chromium·Spring·PostgreSQL, 두 회원으로 지운 뒤 만료 안내 확인 |
| O | R061 | P0 | `GET /server-invites/{code}` | `guest` | 서버 초대 정보 조회 | 12/31 로컬 Chromium·Spring·PostgreSQL, 두 회원으로 로그인 전 조회, 지운 링크 410 확인 |
| O | R062 | P0 | `POST /server-invites/{code}/join` | `guest` | 서버 가입 | 12/31 로컬 Chromium·Spring·PostgreSQL, 두 회원으로 로그인 뒤 가입, 다시 요청해도 한 번만 가입 확인 / [1/2 PP-120](features/server-moderation/design.md#pp120-public) 차단 중 유효한 초대도 403과 안내 |
| X | R083 | P0 | `POST /channels/{channel_id}/translations` | `channel-text` | 메시지 번역 (여러 건) | — |
| X | R045 | P1 | `GET /rooms/{room_id}/utterances/{utterance_id}/back-translation` | `call-fix` | 현재 언어별 역번역 확인 | — |
| X | R046 | P1 | `POST /rooms/{room_id}/utterances/{utterance_id}/reports` | `party-call` | 통역 확인 요청을 화자에게 전달 | — |
| X | R047 | P1 | `POST /games/drafts` | `server-create` | 미등록 게임의 용어 팩 연결, 부족한 용어 초안 생성 | — |
| O | R048 | P1 | `DELETE /rooms/{room_id}/glossary/{term_id}` | `glossary` | 등록 용어 삭제, 기본 용어로 복귀 | [12/30 로컬](features/PP-56.md#7-검증-결과-및-남은-한계) 되돌리면 기본 번역으로 복귀. 권한 거절은 화면 테스트로만 확인 |
| O | R049 | P1 | `GET /glossary-sets` | `glossary` | 내 용어집과 서버 용어집 목록 | 1/1 로컬 Chromium·Spring·PostgreSQL·Redis, 두 회원으로 다른 멤버가 저장한 서버 용어집이 보이고, 역할을 맡긴 뒤에만 저장할 서버와 삭제가 나오는 것 확인 |
| O | R050 | P1 | `POST /glossary-sets` | `glossary` | 방 용어를 용어집으로 저장 | 1/1 로컬 Chromium·Spring·PostgreSQL·Redis, 두 회원으로 서버 용어집으로 저장 확인. 권한 거절은 자동 시험으로만 확인 |
| O | R051 | P1 | `POST /rooms/{room_id}/glossary-sets` | `glossary` | 저장한 용어집을 방에 불러오기 | 1/1 로컬 Chromium·Spring·PostgreSQL·Redis, 두 회원으로 방에 있던 용어 유지와 안내, 워커의 읽기 함수로 용어 반영 확인 |
| O | R141 | P1 | `DELETE /glossary-sets/{glossary_set_id}` | `glossary` | 저장한 용어집 삭제 | 1/1 로컬 Chromium·Spring·PostgreSQL·Redis, 두 회원으로 한 번 더 묻고 지우며 불러온 용어가 남는 것 확인 |
| O | R142 | P1 | `GET /glossary-sets/{glossary_set_id}` | `glossary` | 저장한 용어집의 용어 보기 | 1/1 로컬 Chromium·Spring·PostgreSQL·Redis, 용어집 관리 권한이 없는 서버 멤버가 안의 용어를 보는 것 확인 |
| X | R063 | P1 | `PATCH /channels/{channel_id}` | `channel-settings` | 채널 이름·설정 수정 | — |
| X | R064 | P1 | `DELETE /channels/{channel_id}` | `channel-delete` | 채널 삭제, 채널 초대 만료 | — |
| O | R067 | P1 | `POST /servers/{server_id}/clone` | `server-options` | 카테고리·채널 구성을 복사해 새 서버 생성 | [2027-01-02 로컬](architecture/server-channels.md#pp-107) 카테고리와 채널이 같은 비공개 서버가 생기고 멤버는 소유자뿐 |
| O | R068 | P1 | `PATCH /servers/{server_id}/onboarding` | `server-options` | 이용 규칙·환영 문구 설정 | [2027-01-02 로컬](architecture/server-channels.md#pp-107) 규칙에 동의해야 가입. 가입하면 고른 채널에 환영 글이 바로 표시 |
| O | R147 | P1 | `PUT /servers/{server_id}/rules/seen` | `server-options` | 서버 규칙을 읽었다고 저장 | [2027-01-02 로컬](architecture/server-channels.md#pp-107) 규칙을 열면 빨간 점이 사라지고 새로 고쳐도 유지 |
| O | R069 | P1 | `PATCH /servers/{server_id}` | `server-options` | 이름·대표 게임·공개 범위·초대 범위 수정 | [2027-01-02 로컬](architecture/server-channels.md#pp-107) 초대를 막으면 멤버의 링크가 만료되고 다시 열면 동작. [2027-01-02 로컬](architecture/server-channels.md#pp-106) 공개와 비공개 전환, 이름 변경이 메뉴에 반영. 일반 멤버 403, `official`을 보내면 422 |
| O | R070 | P1 | `POST /servers/{server_id}/join` | `explore` | 공개 서버 가입 | [2027-01-02 로컬](architecture/server-channels.md#pp-106) 가입 뒤 새 서버의 채널과 지난 대화 표시. 그사이 비공개가 된 서버는 404와 안내 / [1/2 PP-120](features/server-moderation/design.md#pp120-public) 차단 403과 강퇴 후 재가입 201 |
| O | R071 | P1 | `GET /discover/servers` | `explore` | 공개 서버 검색 | [2027-01-02 로컬](architecture/server-channels.md#pp-106) 이름·게임·공식 여부로 찾기, 공식 서버 먼저 표시, 비공개 서버 제외 / [1/2 PP-120](features/server-moderation/design.md#pp120-public) 차단 회원을 인원과 사용 언어에서 제외 |
| O | R129 | P1 | `POST /agent/messages` | `set-agent` | 방 밖에서 AI 입력·슬래시 명령 전송 및 결과 확인 | [2027-01-03 로컬](features/PP-96.md#checked) 방 밖의 AI 창에서 문장으로 초안을 받아 방 만들기. 모르는 명령은 거절 |
| O | R150 | P1 | `POST /rooms/{room_id}/agent/messages` | `set-agent` | 방 안에서 AI 입력·슬래시 명령 전송 및 결과 확인 | [2027-01-03 로컬](features/PP-96.md#checked) AI 창과 채팅의 `/`로 음량, 듣는 언어, 게임 바꾸기, 내보내기, 새 방. 채팅에는 저장되지 않음 |
| O | R151 | P1 | `GET /agent/commands` | `set-agent` | `/` 목록 | [2027-01-03 로컬](features/PP-96.md#checked) 방 밖에서는 방 만들기만, 방장이 아니면 방장 명령을 뺀 목록 표시 |
| X | R130 | P2 | `POST /rooms/{room_id}/transcripts` | `party-call` | 대화 기록 시작 (전원 동의 필요) | — |
| X | R131 | P2 | `DELETE /rooms/{room_id}/transcripts/current` | `party-call` | 기록 중지·삭제 | — |
| X | R132 | P2 | `POST /bots` | 봇 연동 | 봇 등록, 토큰 발급 | — |
| X | R133 | P2 | `POST /bots/{bot_id}/token` | 봇 연동 | 봇 토큰 재발급 | — |
| X | R134 | P2 | `PUT /servers/{server_id}/bots/{bot_id}` | 봇 연동 | 서버에 봇 추가, 권한 범위 지정 | — |
| X | R135 | P2 | `DELETE /servers/{server_id}/bots/{bot_id}` | 봇 연동 | 서버에서 봇 제거 | — |

## 소희

| 연동 | ID | 우선 | 메서드와 경로 | 대표 화면 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|---|
| O | R029 | P0 | `PUT /rooms/{room_id}/participants/me/consents` | `consent` | 참여자 동의 변경 | [12/28 로컬](room-entry.md) 인증 누락 시 401과 이전 선택 유지, 재시도·철회 시 목소리 복제 동의 보존 |
| X | R036 | P0 | `POST /voice-samples` | `voice-enroll` | 샘플 메타 등록 및 업로드 URL 발급 | — |
| X | R037 | P0 | `DELETE /voice-samples/{voice_sample_id}` | `set-myvoice` | 녹음·특징값 삭제 | — |
| X | R079 | P0 | `GET /channels/{channel_id}/messages` | `channel-text` | 채널·DM·스레드 기록 조회 | 12/31 채널 50개씩 조회, 누락 105개 중 복구 두 번째 요청 실패 후 재시도 성공. DM·스레드 대기 |
| X | R080 | P0 | `POST /channels/{channel_id}/messages` | `channel-text` | 전송·답장·스레드 중복 방지 | 12/31 채널 전송 응답 유실 후 같은 ID 재전송, 두 계정에 한 번 표시. 답장·스레드 대기 |
| O | R081 | P0 | `PATCH /channels/{channel_id}/messages/{message_id}` | `channel-edit` | 메시지 수정 | 1/2 로컬 Chromium 작성자 수정·거절·요청 중단 후 재시도 (DM 접근 대역) |
| O | R082 | P0 | `DELETE /channels/{channel_id}/messages/{message_id}` | `channel-text` | 메시지 삭제 | 1/2 로컬 Chromium 작성자·소유자 삭제 및 거절·재시도, 역할 화면에서 위임 부여 후 삭제, 확인 중 회수 후 403 (DM 접근 대역) |
| O | R084 | P0 | `PUT /channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | `thread` | 이모지 반응 추가 | [1/2 로컬](features/PP-61.md#pp61-qa) 두 계정 반응 추가와 중복 방지 |
| O | R085 | P0 | `DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | `thread` | 이모지 반응 취소 | [1/2 로컬](features/PP-61.md#pp61-qa) 내 반응 취소 후 상대 집계 유지 |
| O | R149 | P0 | `GET /channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | `channel-text` | 이모지 반응 참여자 | [1/2 로컬](features/PP-61.md#pp61-qa) 두 참여자 명단과 비회원 거부 |
| O | R086 | P0 | `GET /channels/{channel_id}/pins` | `channel-text` | 고정 메시지 목록 | [1/2 로컬](features/PP-61.md#pp61-qa) 고정 목록과 원문 이동 |
| O | R087 | P0 | `PUT /channels/{channel_id}/messages/{message_id}/pin` | `channel-text` | 메시지 고정 | [1/2 로컬](features/PP-61.md#pp61-qa) 고정 알림과 10건 상한 |
| O | R088 | P0 | `DELETE /channels/{channel_id}/messages/{message_id}/pin` | `channel-text` | 고정 해제 | [1/2 로컬](features/PP-61.md#pp61-qa) 해제 후 재고정과 이력 구분 |
| O | R019 | P1 | `GET /me/notification-settings` | `set-notify` | 알림 설정 조회 | 12/31 로컬 Chromium·Spring 조회 실패 후 재시도, 재접속 시 소속·설정·최신 순번 복원 |
| O | R020 | P1 | `PATCH /me/notification-settings` | `set-notify` | 전체·서버·채널별 알림 수정 | 12/31 저장 실패 시 이전 값 유지, 재시도로 채널 무음과 개인 멘션 예외 저장 후 재접속 검증. 01/02 대화 하나만 끄고 다시 켜기 |
| X | R091 | P1 | `GET /messages/search` | `search` | 메시지 검색 (q, author, channel, 기간) | — |
| X | R092 | P1 | `POST /channels/{channel_id}/scheduled-messages` | `schedule` | 예약 전송 등록 | — |
| X | R093 | P1 | `GET /me/scheduled-messages` | `schedule` | 내 예약 목록 | — |
| X | R094 | P1 | `DELETE /me/scheduled-messages/{scheduled_id}` | `schedule` | 예약 취소 | — |
| X | R095 | P1 | `GET /gifs/search` | `channel-text` | GIF 검색 (외부 서비스 중계) | — |
| X | R096 | P1 | `GET /stickers` | `channel-text` | 스티커 목록 | — |
| X | R119 | P2 | `GET /servers/{server_id}/automod` | `automod` | 자동 관리 규칙 조회 | — |
| X | R120 | P2 | `PUT /servers/{server_id}/automod` | `automod` | 금지어, 도배, 스팸, 경고 규칙 설정 | — |
| X | R121 | P2 | `POST /channels/{channel_id}/messages/bulk-delete` | `bulk-delete` | 메시지 일괄 삭제 | — |

## 영민

| 연동 | ID | 우선 | 메서드와 경로 | 대표 화면 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|---|
| O | R022 | P0 | `POST /rooms` | `party-confirm` | 파티 생성과 초대 링크 발급 | [12/28 로컬](room-entry.md) `POST /guest-sessions` 204 후 약관·버전을 포함해 생성, 정원 검증, 응답 유실 후 같은 요청 복구와 세션 유실 시 거절 |
| O | R023 | P0 | `GET /rooms` | `home` | 게임·언어별 공개 파티와 빈자리 조회 | [12/30 로컬](room-entry.md#pp38-check) 회원 홈에서 게임·언어 검색과 입장, 만석 후 필터 유지·목록 갱신, 세션 만료 시 로그인 이동 확인. Google만 시험용 인증 서버 사용 |
| O | R024 | P0 | `GET /rooms/{room_id}` | `call-reconnect` | 재접속 시 방·인원·개인 설정 복원 | [12/28 로컬](room-entry.md) 입장 후 참여자와 내 설정 조회, 인증 누락 후 재시도. 새로고침 복귀·음성 재접속은 미검증 |
| O | R025 | P0 | `GET /invites/{code}` | `code-ok` | 링크와 별도 입력 코드로 초대 정보 확인 | [12/27 로컬](room-entry.md) 유효한 초대에서만 세션 발급, 만료 후 재입력. [12/31 로컬](room-entry.md#pp38-check) 내보낸 계정은 403 안내 후 입장 요청 없이 홈 복귀 |
| O | R026 | P0 | `POST /invites/{code}/join` | `channel-voice` | 가입 없이 입장하고 방과 음성 세션 연결 | [12/28 로컬](room-entry.md) 약관·버전을 포함한 입장과 정원 경합, 만석 후 같은 요청의 토큰 재발급. 입장 뒤 실제 음성 통화 연결 |
| X | R028 | P0 | `DELETE /rooms/{room_id}/participants/me` | `call-leave` | 퇴장 | 12/28 임시방 퇴장 204, 같은 토큰 재요청 401, 마지막 퇴장 후 초대 410 확인. 1:1 종료 미검증 |
| O | R031 | P0 | `PATCH /rooms/{room_id}` | `party-call` | 방 공개 범위, 게임, 맵 변경 | [12/30 로컬](room-entry.md#pp38-check) 방장 전환·기존 초대 유지, 일반 참여자 변경 버튼 숨김과 403, 다른 브라우저의 변경 알림 수신 확인. 1/1 로컬에서 게임을 바꾸면 다른 참여자 화면의 게임과 용어 수가 함께 바뀌는 것 확인 |
| O | R032 | P0 | `POST /rooms/{room_id}/invite-code` | `party-invite` | 입력 코드 재발급 후 기존 링크 유지 | [12/25 로컬](room-entry.md) 코드 재발급과 링크 유지, 인증 누락 후 재시도 |
| O | R033 | P0 | `DELETE /rooms/{room_id}/participants/{participant_id}` | `party-call` | 참여자 내보내기·재입장 제한 | [12/30 로컬](room-entry.md#pp38-check) 게스트 통화 해제·초대 교체, 권한 거부와 자진 퇴장 경합, 시험 계정 재로그인 후 목록·링크·숫자 코드 입장 거부 확인 |
| O | R136 | P0 | `GET /room-sessions/current` | `call-reconnect` | 현재 참여 중인 방 조회 | [12/28 로컬](room-entry.md#새로고침과-비정상-이탈-확인) 게스트 참여·활성 탭 조회, 세션이 없을 때 새 입장 없이 안내 |
| O | R137 | P0 | `POST /room-sessions/resume` | `call-reconnect` | 기존 참여자로 복귀 | [12/28 로컬](room-entry.md#새로고침과-비정상-이탈-확인) 새로고침과 만석 초대에서 동일 참여자 복귀, 이전 통화 이동 취소와 상태 변경 시 409 재확인 |
| O | R138 | P0 | `PUT /rooms/{room_id}/participants/me/call` | `channel-voice` | 통화 연결 또는 방 대기 전환 | [12/28 로컬](room-entry.md#새로고침과-비정상-이탈-확인) LiveKit 연결과 방 대기 전환, 같은 변경 번호의 뒤늦은 요청 409 후 재조회·갱신, 첫 연결 보고 503 모의 후 대기 전환·65초 뒤 자리 유지 |
| X | R089 | P0 | `POST /files` | `upload` | 파일 메타데이터 등록, S3 업로드 URL 발급 | — |
| X | R090 | P0 | `GET /files/{file_id}` | `upload` | 접근 권한 확인 후 다운로드용 서명 URL 발급 | — |
| X | R098 | P0 | `POST /friend-requests` | `friend-requests` | 친구 요청 (닉네임 + 식별번호) | — |
| X | R099 | P0 | `GET /friend-requests` | `friend-requests` | 받은·보낸 요청 목록 | — |
| X | R100 | P0 | `POST /friend-requests/{request_id}/accept` | `friend-requests` | 요청 수락 | — |
| X | R101 | P0 | `POST /friend-requests/{request_id}/decline` | `friend-requests` | 요청 거절 | — |
| X | R102 | P0 | `GET /friends` | `friends` | 친구 목록 (지금 보이는 활동 상태 포함) | — |
| X | R103 | P0 | `DELETE /friends/{user_id}` | `friends` | 친구 삭제 | — |
| X | R104 | P0 | `POST /rooms/{room_id}/friend-invites` | `party-invite` | 친구를 현재 방으로 초대 | — |
| X | R139 | P0 | `GET /room-invites/{invite_id}/status` | `dm` | 최신 초대 상태 | PP-42 연동 경로 제안 |
| X | R140 | P0 | `POST /room-invites/{invite_id}/resolve` | `dm` | 수신자 확인 후 입장 코드 교환 | PP-42 연동 경로 제안 |
| X | R039 | P1 | `GET /admin/usage` | 운영 지표 | 통역 처리량·AI 비용 조회 | — |
| O | R065 | P1 | `GET /channels/{channel_id}/permissions` | `channel-settings` | 문자·공지 채널 권한 조회 (기본 비활성) | 2027-01-02 로컬 Chromium·Spring 격리 시험에서 문자·공지 조회, 비소유자 403과 기본 비활성 501 확인. 운영 비활성 |
| O | R066 | P1 | `PUT /channels/{channel_id}/permissions` | `channel-settings` | 문자·공지 채널 권한 교체·초기화 (기본 비활성) | 2027-01-02 로컬 Chromium·Spring 격리 시험에서 개인 쓰기 거절·복구, 두 창의 409 재조회와 비공개 초기화 확인. 운영 비활성 |
| O | R072 | P1 | `GET /servers/{server_id}/members` | `members` | 멤버 목록 (역할 포함) | 2026-12-30 로컬 Chromium·Spring, 테스트 세션으로 목록·재접속 및 401·403 확인 / 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 순위별 배정 목록 |
| O | R073 | P1 | `GET /servers/{server_id}/roles` | `roles` | 역할 목록 | 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 목록 200·탈퇴 후 403 및 재시도. 1/2 메시지 관리 위임은 소유자에게만 표시 |
| O | R074 | P1 | `POST /servers/{server_id}/roles` | `roles` | 역할 생성 (이름, 색상, 권한) | 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 생성 201·소유자 변경 후 403. 1/2 메시지 관리 기본 해제·명시적 부여 확인 |
| O | R075 | P1 | `PATCH /servers/{server_id}/roles/{role_id}` | `roles` | 역할 수정, 순서 변경 | 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 순서·이름 수정 200·권한 변경 후 403. 1/2 Chromium에서 메시지 관리 부여·회수 및 타 위임 보존 검사(서버) |
| O | R076 | P1 | `DELETE /servers/{server_id}/roles/{role_id}` | `roles` | 역할 삭제 | 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 삭제 204·403·404 재조회 |
| O | R077 | P1 | `PUT /servers/{server_id}/members/{user_id}/roles/{role_id}` | `members` | 역할 부여 | 2026-12-30 로컬 Chromium·Spring, 테스트 세션으로 지정 204 및 권한 변경 뒤 403·재조회 / 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 겸임 배정 204·권한 변경 후 403 |
| O | R078 | P1 | `DELETE /servers/{server_id}/members/{user_id}/roles/{role_id}` | `members` | 역할 회수 | 2026-12-30 로컬 Chromium·Spring, 테스트 세션으로 회수 204 및 권한 변경 뒤 403·재조회 / 2026-12-31 로컬 Chromium → Spring MockMvc → PostgreSQL, 테스트 회원으로 개별 회수 204·권한 변경 후 403 |
| X | R097 | P2 | `GET /me/limits` | `upload` | 업로드 한도 조회 | — |
| O | R116 | P2 | `POST /reports` | `report` | 신고 (계정, 발언, 메시지, 서버) | [1/2 로컬](features/reports/design.md#웹-신고-접수-검증) 운영 빌드에서 채팅 글·작성자·서버·DM 글·초대 접수 201, 중복 409 및 DB 5건 확인. [두 탭에서 계정 전환](features/reports/design.md#계정-전환-중-신고-검증) 시 403, 추가 저장 없음. [음성방](features/reports/design.md#음성방-신고-통합-검증) LiveKit 통화에서 6건 접수, 중복 409·게스트 대상 404 확인 |
| X | R117 | P2 | `GET /servers/{server_id}/reports` | `review` | 신고 목록 조회 | — |
| X | R118 | P2 | `PATCH /reports/{report_id}` | `review` | 신고 처리 상태 변경 | — |
| O | R122 | P2 | `PUT /servers/{server_id}/members/{user_id}/timeout` | `sanction` | 타임아웃 적용 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 제한 적용 204, 세션 변경 403 확인 |
| O | R123 | P2 | `DELETE /servers/{server_id}/members/{user_id}/timeout` | `sanction` | 타임아웃 해제 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 제한 해제 204, 세션 변경 403 확인 |
| O | R124 | P2 | `DELETE /servers/{server_id}/members/{user_id}` | `sanction` | 서버에서 강제 퇴장 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 목록에서 퇴장 204, 세션 변경 403 확인 |
| O | R125 | P2 | `GET /servers/{server_id}/bans` | `bans` | 차단 목록 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 조회·재시도 200, 세션 변경 403 확인 |
| O | R126 | P2 | `PUT /servers/{server_id}/bans/{user_id}` | `bans` | 서버 차단 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 차단 후 멤버 목록 제외 204, 세션 변경 403 확인 |
| O | R127 | P2 | `DELETE /servers/{server_id}/bans/{user_id}` | `bans` | 서버 차단 해제 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 해제 후 명단 복구 204, 세션 변경 403 확인 |
| O | R148 | P2 | `DELETE /servers/{server_id}/members/me` | `members` | 서버 나가기 | [1/2 웹 연동](features/server-moderation/design.md#pp120-web) 탈퇴 후 홈 이동 204, 세션 변경 403 확인 |

## 실시간 이벤트

친구 초대는 W12의 `ROOM_INVITE` 한 건으로 전달한다. 이전 W20 번호는 재사용하지 않는다.

S는 API 서버, C는 클라이언트다. 방은 `/ws/rooms/{room_id}`, 개인은 `/ws/me`에 연결한다. 명령은 요청 위치에 따라 두 경로 중 하나를 사용하고 요청자에게만 응답한다. 재생 시각은 이 연결로 보내지 않는다([형식](api/livekit-audio.md#playback-rpc)).

| 연동 | ID | 우선 | 담당 | 연결 | 방향 및 이벤트 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|---|---|
| O | W01 | P0 | 영민 | 방 | S→C `participant.joined` | 참여자 입장 | [12/28 로컬](room-entry.md) 신규 입장 시 방장 목록 갱신, 응답 유실 후 재시도 시 중복 알림 없음 |
| O | W02 | P0 | 영민 | 방 | S→C `participant.left` | 참여자 퇴장, 내보내기 | [12/30 로컬](room-entry.md#pp38-check) 자진 퇴장 시 명단 갱신, 내보내기 시 양쪽 브라우저에서 removed 수신과 대상 퇴장 확인 |
| X | W03 | P0 | 영민 | 방 | S→C `participant.updated` | 참여자 정보 변경 | — |
| O | W04 | P0 | 영민 | 방 | S→C `room.updated` | 방장 승계, 공개 범위·게임·맵 변경 | 12/28 임시방 승계 후 새 방장의 초대 조회 확인. [12/30 로컬](room-entry.md#pp38-check) 공개 전환 시 참여자 화면 갱신, 비방장 변경 거부 확인 |
| X | W05 | P0 | 상철 | 방 | S→C `glossary.updated` | 방 용어 등록·교정·삭제 | — |
| X | W06 | P0 | 지호 | 방 | S→C `interpretation.status` | 통역 장애·복구 | — |
| X | W07 | P0 | 소희 | 방 | S→C `voice_clone.status` | 목소리 복제 상태 변경 | — |
| X | W08 | P1 | 상철 | 방 | S→C `utterance.reported` | 청자가 내 발화의 통역 확인을 요청 | — |
| X | W09 | P2 | 지호 | 방 | S→C `moderation.warned` | 발언 경고 | — |
| X | W10 | P2 | 상철 | 방 | S→C `glossary.candidate` | 반복해서 나온 미등록 은어 제안 | — |
| X | W11 | P2 | 상철 | 방 | S→C `transcript.updated` | 대화 기록 시작·중지 | — |
| O | W12 | P0 | 소희 | 개인 | S→C `message.created` | 새 메시지 | 12/31 두 계정 실제 채널 전송, 응답 유실 시 중복 제거, 재접속 후 누락 조회. 탈퇴 후 발송 차단 |
| O | W13 | P0 | 소희 | 개인 | S→C `message.updated` | 메시지 수정, 링크 미리보기 추가(P1) | 1/2 로컬 Chromium 두 세션 수정 반영·재접속, P1 제외 (DM 접근 대역) |
| O | W14 | P0 | 소희 | 개인 | S→C `message.deleted` | 메시지 삭제 | 1/2 로컬 Chromium 두 세션 삭제 반영·재접속 (DM 접근 대역) |
| O | W15 | P0 | 소희 | 개인 | S→C `reaction.updated` | 이모지 반응 추가·취소 | [1/2 로컬](features/PP-61.md#pp61-qa) 상대 집계와 본인 선택 구분 |
| O | W16 | P0 | 소희 | 개인 | S→C `pin.updated` | 메시지 고정·해제 | [1/2 로컬](features/PP-61.md#pp61-qa) 고정·해제 동기화와 이력 갱신 |
| O | W17 | P0 | 소희 | 개인 | S→C `mention.created` | 나를 멘션 | 12/31 개인 멘션 시 두 탭에서 W12·W17 수신, 알림 요청 합계 1회. 무음 예외 복구 확인 |
| X | W18 | P0 | 영민 | 개인 | S→C `friend.requested` | 친구 요청 도착 | — |
| X | W19 | P0 | 영민 | 개인 | S→C `friend.updated` | 친구 수락·삭제 | — |
| X | W21 | P0 | 지호 | 개인 | S→C `call.incoming` | 전화 수신 | — |
| X | W22 | P0 | 지호 | 개인 | S→C `call.accepted` | 상대가 수락 | — |
| X | W23 | P0 | 지호 | 개인 | S→C `call.ended` | 통화 종료 | — |
| X | W24 | P0 | 상철 | 개인 | S→C `server.updated` | 채널·카테고리·멤버 변경 | — |
| X | W25 | P0 | 상철 | 개인 | S→C `voice.updated` | 음성 채널 인원·언어 변경 | — |
| O | W26 | P0 | 지호 | 개인 | S→C `presence.updated` | 활동 상태 변경 | [2027-01-02 로컬](features/PP-52.md#7-검증-결과-및-남은-한계) 두 회원 이상으로 상태 변경, 탭 종료, 무응답 연결, 서버 재시작 확인 |
| X | W27 | P0 | 상철 | 명령 | S→C `agent.confirm_request` | 실행해도 되는지 확인 요청 | — |
| X | W28 | P0 | 상철 | 명령 | C→S `agent.confirm` | 확인 응답 (yes / no) | — |
| X | W29 | P0 | 상철 | 명령 | S→C `agent.reply` | 처리 결과, 되묻기 | — |
| X | W30 | P0 | 상철 | 명령 | S→C `client.command` | 브라우저가 실행할 명령 | — |
| X | W31 | P0 | 상철 | 명령 | C→S `client.command_result` | 실행 결과 | — |
| O | W32 | P0 | 지호 | 개인 | S→C `dm.updated` | 그룹 이름·참여자 변경 | [01/02 로컬](features/PP-50.md#check) 여러 계정의 실제 화면에서 이름·참여자 변경 즉시 반영 |

## 서비스 간 연결

REST 합계에 포함하지 않는다. 내부 HTTP는 워커가 Spring Boot에 전달하며 브라우저에서 직접 요청하지 않는다.

| 연동 | ID | 담당 | 연결 | 확인할 결과 | 근거 |
|---|---|---|---|---|---|
| X | I01 | 지호 | `POST /internal/ai-events` | 장애·복제·품질 이벤트 중복 제거 | — |
| X | I02 | 상철 | `POST /internal/voice-commands` | 워커의 요청과 확인 응답, 중복 실행 방지 | — |
| X | D01 | 지호 | LiveKit 음성 | 참여자별 마이크 송수신 및 원음 전환 | — |
| X | D02 | 지호 | LiveKit DataChannel | 발화별 자막 수신과 CC 표시 전환 | — |
| X | D03 | 영민 | 통역 재생 큐 | 긴급 우선, 취소·재연결 후 잔여 음성 정리 | — |
| X | D04 | 소희 | S3 음성 샘플 | 서명 URL 직접 업로드 및 삭제 후 재사용 방지 | — |
| X | D05 | 영민 | S3 첨부 파일 | 업로드 후 첨부, 다운로드 권한 차단 | — |
| X | D06 | 소희 | 방 소켓 | 입·퇴장에 맞춘 연결 해제 및 재접속 | — |
| X | D07 | 소희 | 개인 소켓 | 로그인 및 로그아웃에 맞춘 구독·해제 | — |
| X | D08 | 지호 | LiveKit 화면 공유 | 공유 시작·시청·종료 | [01/02 로컬](features/PP-90.md#7-검증-결과-및-남은-한계) 브라우저 세 개와 시험용 화면으로 공유, 시청, 종료를 확인. 실제 창 고르기, 두 기기, 데스크톱 앱은 미검증 |

<a id="unlisted"></a>

## 연동 ID가 없는 경로

`bb54348`에서 별도 행을 찾지 못한 컨트롤러다. 경로 존재만으로 연동 완료나 담당을 확정하지 않는다.

- **게스트 세션과 동의**　[POST /guest-sessions](../backend/src/main/java/com/pingpong/api/auth/GuestSessionController.java#L28) · [POST /guest-consents](../backend/src/main/java/com/pingpong/api/consent/GuestConsentController.java#L52) · [PUT /guest-consents/{entryId}/transcript](../backend/src/main/java/com/pingpong/api/consent/GuestConsentController.java#L66)
- **Google 가입**　[GET·POST /auth/google/signup](../backend/src/main/java/com/pingpong/api/auth/AuthController.java) · [명세](api/p0/auth-profile-call.md#get-authgooglesignup)
- **이메일 가입의 인증번호 확인**　[POST /auth/email/verify](../backend/src/main/java/com/pingpong/api/auth/AuthController.java) · [명세](api/p0/auth-profile-call.md#post-authemailverify)
- **방의 복제 설정**　[GET /rooms/{room_id}/participants/me/voice-sample](../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java#L34) · [PUT /rooms/{room_id}/participants/me/voice-sample](../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java#L39)
- **샘플 검증과 미리 듣기**　[POST /voice-samples/{id}/recognize](../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L34) · [POST /voice-samples/{id}/preview](../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L52) · [POST /internal/voice-clones/check](../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L62) · [POST /internal/voice-clones/reference](../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L70) · [GET /voice-samples/{id}/availability](../backend/src/main/java/com/pingpong/api/voice/VoiceSampleController.java#L64)

## 팀 문서

[기능별 책임과 인계](guide/responsibilities.md) · [변경 이력](decisions/README.md) · [API 명세](api/README.md) · [공동 검증](qa-mvp.md)
