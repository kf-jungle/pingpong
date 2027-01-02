# 메인 API 명세서

> 팀 노션 문서(2026-12-24 16:28 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

| 항목 | 내용 |
|---|---|
| 버전 | v0.10 (Draft) |
| 최종 수정 | 2026-12-24 |
| 상태 | 팀 검토 전. P1~P2는 설계 후보이며 구현 시점에 확정 |
| 우선순위 기준 | PRD v1.6, 전체 기능 목록 (PRD v1.6 반영본) |
| 서버 구조 기준 | 노션 기술 설계 및 ADR (2026-12-23 확인) |
| 구성 | 이 문서(공통 규칙) + 세부 명세서 3개 |

2026.12.24 개정본 교차검증 (상철)

- 변경이력(팀 노션)

- ▸ 이전 수정내역

    **2026.12.24 개정** · 변경 이력(팀 노션)

## 1. 문서 구성

| 문서 | 다루는 것 | 누가 보나 |
|---|---|---|
| [REST API 명세서](rest.md) | 브라우저용 REST 명세 150개 경로 조합. 메서드와 경로를 함께 세며 LiveKit 웹훅을 포함한다. | 전원 |
| [WebSocket 이벤트 명세서](websocket.md) | Spring Boot와 브라우저가 실시간으로 주고받는 이벤트 | 전원 |
| [AI 인터페이스 명세서](ai-interface.md) | Spring Boot와 Python 워커 사이의 내부 API 2개, Redis 데이터, 통역 단계별 입출력, 텍스트 AI | 통역, 에이전트, 방 담당 |

- ▸ 문서 파일
    - [REST API 명세서](rest.md)
    - [WebSocket 이벤트 명세서](websocket.md)
    - [AI 인터페이스 명세서](ai-interface.md)

## 2. 시스템 구성

```mermaid
flowchart LR
    B["브라우저<br/>React"]
    S["Spring Boot<br/>로그인 · 권한 · 방 · 채팅"]
    W["Python 워커<br/>음성 인식 · 번역 · 음성 합성"]
    L["LiveKit<br/>음성 중계"]
    D[("PostgreSQL")]
    B -->|"REST"| S
    S <-->|"WebSocket"| B
    B <-->|"음성"| L
    L <-->|"음성 · 자막"| W
    S -->|"방 설정 · 용어집"| R[("Redis")]
    R --> W
    W -->|"내부 HTTP"| S
    S --> D
    S -->|"텍스트 AI"| A["OpenAI"]
    B -->|"파일"| F[("S3")]
```

**무엇을 어디로 보내나**

| 상황 | 방식 | 명세서 |
|---|---|---|
| 조회, 생성, 수정, 삭제 | REST | 1 |
| 다른 사람의 행동이나 상태를 바로 알림 | WebSocket | 2 |
| 음성, 화면 공유, 자막 | LiveKit | 3 (화면 공유는 LiveKit SDK) |
| 방 설정, 합친 용어집, 통화 중 바뀐 설정 | Redis (Spring Boot → 워커) | 3 |
| 통역 상태, 품질 기록, 음성 명령 | 내부 HTTP (워커 → Spring Boot) | 3 |
| 채팅 번역, 초대 문구, 방 초안, 에이전트 | Spring Boot가 OpenAI 호출 | 3 |
| 첨부 파일, 목소리 녹음 | S3에 바로 업로드 (주소는 Spring Boot가 발급) | 1 |

- 브라우저의 서비스 API 요청은 Spring Boot가 받는다. 브라우저가 직접 연결하는 대상은 음성용 LiveKit과 서명 URL로 파일을 주고받는 S3다. Python 워커는 HTTP 요청을 받지 않는다.
- DB는 Spring Boot만 읽고 씀. Redis도 Spring Boot만 쓰고 워커는 읽기만 함
- 음성과 자막은 Spring Boot를 거치지 않음

## 3. 공통 규칙

| 항목 | 규칙 |
|---|---|
| Base URL | `/api/v1` (표에서는 생략) |
| 형식 | JSON, UTF-8, 필드명 `snake_case`. 파일은 응답으로 받은 `upload_url`로 S3에 바로 전송 |
| 시각 | UTC, ISO 8601 (`2026-12-22T12:00:00Z`) |
| 언어 코드 | `ko`, `en`, `ja`, `zh` |
| 인증 | 로그인 사용자: 세션 쿠키(`SESSION`, HttpOnly) / 방 참여자·게스트: `Authorization: Bearer {room_token}` |
| 성공 응답 | 200 조회·수정, 201 생성, 202 비동기 접수, 204 본문 없음 |
| 실패 응답 | `{ "code": "ROOM_FULL", "message": "..." }`. 화면 문구는 `code` 기준으로 표시 |
| 요청 제한 | Nginx가 막은 요청도 429와 `TOO_MANY_REQUESTS` 형식으로 응답 (Nginx 기본 응답은 503이므로 설정 필요) |
| 페이지네이션 | 커서 방식, `before`, `limit` |
| 수정 요청 | `PATCH`는 변경할 필드만 전송 |
| 중복 요청 | 메시지는 `client_message_id`, 에이전트 명령은 `command_id`, 워커가 보내는 내부 요청은 `event_id`로 한 번만 처리 |
| 방 | 파티방, 음성 채널, 개인 통화는 입장 경로만 다르고 이후 `/rooms/{room_id}` API 공용 |

**우선순위**

| 우선순위 | 의미 | REST API 수 |
|---|---|---|
| P0 | 전체 필수 범위. 12/30 MVP는 이 중 일부 (PRD 3-3) | 83 |
| P1 | 체험 후 선택 | 44 |
| P2 | 후속 확장 | 23 |
| P3 | 플러그인·스킬 등 추후 검토 | - |
| 합계 |  | 150 |

## 4. 핵심 흐름: 초대부터 통역까지

방 생성 후 방장이 `POST /rooms/{room_id}/invite-code`로 6자리 문자열 코드를 발급한다. 재발급하면 이전 6자리 코드만 만료된다. `GET /rooms` 공개 파티 목록은 로그인한 사용자에게 링크 코드를 제공한다. 링크 코드와 6자리 코드는 같은 입장 경로를 사용한다. 필드 이름은 링크 코드가 `invite_code`, 6자리 코드가 `room_code`다. 공개 범위 변경과 내보내기는 REST §3·13을 따른다.

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as Spring Boot
    participant R as Redis
    participant L as LiveKit
    participant W as Python 워커
    B->>S: GET /invites/{code}
    Note over B: 약관 동의, 마이크 테스트
    opt 목소리 샘플 등록
        B->>S: POST /voice-samples (JSON)
        S-->>B: upload_url, voice_sample_id
        Note over B: 녹음을 S3에 직접 업로드
    end
    B->>S: POST /invites/{code}/join
    S->>R: 방 상태, 합친 용어집 저장
    S-->>B: room_token, livekit_token
    B->>S: WebSocket 연결
    B->>L: 음성 연결
    L->>S: 입장 알림 (webhook)
    L->>W: 새 방 배정 (첫 입장일 때)
    W->>R: 변경 구독 후 스냅샷 읽기
    W->>L: 방에 연결
    S->>B: participant.joined
    B->>L: 내 목소리
    L->>W: 화자별 음성
    W->>L: 번역 음성
    L->>B: 번역 음성 재생
```

목소리 복제 결과를 기다리지 않고 입장하며, 준비되기 전에는 기본 음성으로 들림.

**장애와 재접속**　통역 실패 시 청자 앱이 원음을 자동으로 켜고 상태를 알린다. 복구 시 기존 음량·원음 설정으로 돌아간다. 개인 명령은 이때도 통역음과 자막에 내보내지 않는다. 이벤트 재전송 없이 방 조회로 복원한다. REST §13의 실행 상태 필드와 WebSocket §2의 `stage=worker`는 검토 중이다.

**재생 지연 측정**　발화가 실제로 끝난 시각부터 청자 기기에서 첫 통역음이 재생된 시각과 끝까지 재생된 시각까지 측정한다. 워커가 청자와 화자의 브라우저에 [LiveKit RPC](livekit-audio.md#playback-rpc)로 시각을 물어 시계를 보정하고, `playback.recorded`를 내부 HTTP로 보낸다. 워커 송출까지의 단계별 시간은 `quality.recorded`에 있다. 단계별 백분위는 합산하지 않는다.

## 5. 에러 코드

| code | HTTP | 설명 |
|---|---|---|
| **공통** |  |  |
| `INVALID_REQUEST` | 422 | 필수 값 누락, 형식·범위 오류 |
| `LOGIN_REQUIRED` | 401 | 로그인 세션이 없거나 만료됨. 로그인 화면으로 안내 |
| `FORBIDDEN` | 403 | 권한 없음, 다른 방의 `room_token` 사용, 같은 세션에서 중복으로 방 입장, [R116](rest.md#report-create) 신고 창을 연 회원과 요청 시점의 세션 회원 불일치 |
| `NOT_FOUND` | 404 | 대상이 없거나 삭제됨 |
| `TOO_MANY_REQUESTS` | 429 | 짧은 시간에 너무 많이 시도 |
| `INTERNAL_ERROR` | 500 | 서버 내부 오류 |
| **서버 제재** | | |
| `MODERATION_CONFLICT` | 409 | 같은 요청 ID에 다른 내용 사용 또는 대상의 제재 상태 충돌. 목록을 새로 확인한다. |
| **신고** | | |
| `REPORT_DUPLICATE` | 409 | [R116](rest.md#report-create) 같은 회원이 같은 계정 또는 서버를 같은 사유로 10분 안에 다시 신고하거나, 같은 글의 기존 신고가 만료되기 전에 다시 신고함 |
| **계정** |  |  |
| `LOGIN_FAILED` | 401 | Google 로그인 실패, 가입 대기가 없거나 만료됐거나 다른 탭의 가입으로 바뀜, 이메일·비밀번호 불일치 |
| `PASSWORD_RESET_REQUIRED` | 403 | 비밀번호를 연속 5번 틀림. 비밀번호 찾기로 안내 |
| `PASSWORD_NOT_ALLOWED` | 422 | 새 비밀번호가 10~64자가 아니거나 너무 흔하거나 이메일과 같음 |
| `CODE_INVALID` | 422 | 인증번호가 다르거나 만료됐거나 이미 씀 |
| `EMAIL_TAKEN` | 409 | 같은 이메일의 다른 계정이 있음. 자동으로 연결하지 않고 기존 방식의 로그인으로 안내 |
| `NICKNAME_TAKEN` | 409 | 가입할 때 그 닉네임에 남은 번호를 찾지 못했거나, 바꿀 닉네임과 내 번호의 조합을 이미 쓰고 있음 |
| `LEAVE_ROOM_FIRST` | 409 | 이 브라우저가 방에 참여 중이라 로그인할 수 없음. 방에서 나온 뒤 로그인하도록 안내 |
| **서버 · 채널** |  |  |
| `CHANNEL_PERMISSIONS_CHANGED` | 409 | 채널 권한 설정이 조회 후 바뀜. 설정을 다시 읽고 변경 내용을 확인한다. |
| **방 · 통화** |  |  |
| `ROOM_TOKEN_INVALID` | 401 | `room_token`이 없거나 무효(만료, 퇴장, 내보내짐). 초대 코드로 다시 입장하도록 안내 |
| `ROOM_REENTRY_DENIED` | 403 | 방장이 내보낸 회원이 같은 계정으로 해당 방의 초대를 조회하거나 재입장을 요청함. 방이 끝날 때까지 재입장할 수 없음 |
| `SERVER_BANNED` | 403 | 서버에서 차단된 사람이 초대 링크나 공개 서버로 가입하려 함 |
| `SERVER_RULES_NOT_AGREED` | 409 | 서버 규칙에 동의하지 않았거나 읽는 사이 규칙이 바뀜. 지금 규칙을 다시 받아 동의받는다 |
| `INVITE_NOT_FOUND` | 404 | 잘못된 초대 코드 |
| `INVITE_EXPIRED` | 410 | 만료되거나 지운 초대, 방 종료 |
| `PIN_LIMIT_REACHED` | 409 | 채널당 10개 고정 한도 도달 |
| `ROOM_FULL` | 409 | 정원 초과 |
| `ROOM_SESSION_CHANGED` | 409 | 복귀 대상이나 버전이 바뀌었거나 다른 화면의 연결을 옮길지 확인이 필요하다. 현재 참여를 다시 조회한다. |
| `IN_ROOM_ON_OTHER_DEVICE` | 409 | 회원이 다른 기기에서 방에 참여 중. 다시 조회해도 같은 응답이므로 안내만 한다. |
| `ROOM_SESSION_UNAVAILABLE` | 503 | 접속 여부를 확인하지 못했다. 기존 통화를 유지하고 다시 조회한다. |
| `CONSENT_REQUIRED` | 422 | 음성 사용 및 AI 통역 처리 미동의. 회원이 계정에서 동의를 끈 채 입장하거나 방 초안을 요청한 경우와 가입할 때 약관에 동의하지 않은 경우를 포함 |
| `CALL_ENDED` | 410 | 이미 끝난 통화 |
| **통역 · 용어** |  |  |
| `VOICE_SAMPLE_INVALID` | 422 | 너무 짧거나 시끄러운 녹음 |
| `VOICE_CLONE_UNAVAILABLE` | 409 | 목소리 복제 준비 중이거나 5회 모두 실패 |
| `TERM_CONFLICT` | 409 | 확인하는 사이 다른 사람이 같은 용어를 변경 |
| `ROOM_GAME_CHANGED` | 409 | 용어를 적거나 저장하는 사이 방장이 방의 게임을 변경 |
| `UTTERANCE_EXPIRED` | 410 | 역번역할 발화가 이미 지워졌거나, 요청한 사람이 통역으로 듣지 않음 |
| `AI_LIMIT_REACHED` | 429 | 오늘 쓸 수 있는 [AI 횟수](ai-interface.md#ai-daily-limit)를 다 씀 |
| `AI_FAILED` | 502 | AI 응답 실패 또는 시간 초과 |
| **친구 · 파일** |  |  |
| `USER_NOT_FOUND` | 404 | 닉네임과 식별번호가 맞는 사용자 없음 |
| `ALREADY_FRIENDS` | 409 | 이미 친구 |
| `CANNOT_MESSAGE` | 403 | DM·통화를 보낼 수 없는 상대. 차단 여부는 알리지 않음 |
| `FILE_TOO_LARGE` | 413 | 파일 용량 초과 |
| **에이전트** |  |  |
| `COMMAND_NOT_FOUND` | 404 | 맞는 명령 없음. `POST /internal/voice-commands`에서는 [200 응답의 `code`](ai-interface.md#voice-command-not-found)로 전달 |
| `TARGET_AMBIGUOUS` | 409 | 이름이 같은 대상이 여러 개 |
| `CONFIRM_EXPIRED` | 410 | 확인 시간이 지났거나 이미 답함. `POST /internal/voice-commands`에서는 위와 같음 |
| `CLIENT_UNAVAILABLE` | 503 | 명령을 실행할 브라우저가 연결되어 있지 않음 |
| `RESULT_UNKNOWN` | 504 | 브라우저의 실행 결과를 받지 못함 |

## 6. 결정 사항 (2026-12-23, PRD v1.6 기준)

| 내용 | 결정 |
|---|---|
| 상시 서버·채널은 P0 | 팀 |
| 목소리 샘플은 선택 사항. 미동의 시 기본 음성으로 입장하고 샘플을 사용하지 않음 | PP-13 |
| 우선순위는 PRD v1.6을 따름 | 상철 |
| 에이전트 음성 명령 4종(팀원별 음량 조절, 원음 청취 전환, 방 코드 조회, 방 전용 용어 교정)은 P0. 1/6 사용자 체험 필수 | PRD 2-3 |
| 명령은 팀원의 통역음과 자막에 내보내지 않고, 답은 요청자만 들음. 명령하는 원음은 막지 않음 (2026-12-30 결정) | PRD 2-3 |
| 6자리 코드는 P0이며 12/30 MVP에 포함. 공개 파티 찾기는 P0이며 1/6 체험에서 검증 | PRD 2-1 |
| 공개·공식 서버는 P1. 1/6 출시 범위에서 제외 | PRD 2-1, 3-5 |
| 방이 끝날 때까지 내보낸 계정의 재입장을 제한한다. [게스트를 내보낼 때만 초대를 교체한다.](rest.md#초대-코드와-공개-파티) | PRD 5-4 |
| 첫 번역음 지연은 중앙값 0.7초, p95 1초 이내 | PRD 3-7 |
| 통역이 멈추면 원음으로 자동 전환하고 상태를 안내 | PRD 3-3 |
| 긴급한 지시는 일반 발화보다 먼저 번역하고 먼저 재생 | PRD 3-1 |
| 교전 중 통역은 짧은 브리핑 | PRD 1-5 |
| 일상 대화 통역은 회화체 | PRD v1.5. v1.6에는 언급 없음 |
| 용어는 모국어로 뜻만 입력하고 AI가 언어별 표현으로 변환 | PRD 1-5 |
| 방 생성은 로그인 사용자만, 초대받은 사용자는 가입 없이 입장 | 상철 |
| 방 용어 등록은 참여자 누구나 | 상철 |
| 이메일 로그인은 비밀번호 방식, 인증번호는 가입과 재설정에만 사용 | 상철 |
| 브라우저 요청과 텍스트 AI(OpenAI)는 Spring Boot, 통역은 Python 워커. 워커는 설정을 Redis에서 읽고 결과를 내부 HTTP로 전달. 음성은 LiveKit | 팀 아키텍처 문서 (12-23 반영) |
| RDS와 Redis 쓰기는 Spring Boot만 담당 | 팀 아키텍처 문서 |
| 합친 용어집은 버전별 Redis 스냅샷으로 전달 | PRD 5-2 |
| GPU 승인 전에는 상용 음성 API로 개발 | 팀 아키텍처 문서 |
| 에이전트의 방 생성과 통화 발신은 사용자 확인 후 바로 실행. 저장된 동의가 없으면 준비 화면에서 먼저 동의 | 상철 |
| 에이전트는 상용 API 사용 | 상철 |
| \|방 코드 조회는 방장, 등록된 방 용어 수정은 참여자 모두가 기본값. 방장이 범위를 바꾸는 기능은 P1 | 상철 |

## 7. 팀이 먼저 정할 것

여러 담당자에게 걸리는 것만 모음. 나머지는 각 명세서의 마지막 장 참고.

|  | 정할 것 | 걸리는 곳 |
|---|---|---|
| 1 | 로그인 유지 방식은 쿠키 세션으로 정했다. [Google 로그인 설계](../features/login/design.md) | 모든 API |
| 2 | 입장 전 게스트를 구분하는 방법 | 목소리 녹음, 입장 |
| 3 | WebSocket에 `room_token`을 전달하는 방법 | 방 실시간 이벤트 전체 |
| 4 | 연결 끊김을 퇴장으로 보기까지의 시간 | 방, 통역, 채널 인원 |
| 5 | 목소리 복제 5회 실패 시 버튼 잠금 | 목소리 복제 |
| 6 | AI 처리 동의를 계정에 저장하는 방식. [PP-33에서 구현하며 담당자 확인 대기](../features/login/design.md#open-items) | 방 생성, 에이전트 |
| 7 | 에이전트는 앱과 웹 모두 호출어 “핑퐁아”, “Hey PingPong”으로 부른다. 일본어·중국어 호출어와 데스크톱 단축키는 [보류했다](../features/PP-36.md#6-미결정-사항-및-보류-사유재검토-조건) | 에이전트, 통화 화면 |
| 8 | 워커의 외부 HTTPS와 내부 Redis·LiveKit·Spring Boot·GPU 경로를 분리한다. 실제 배포 포트와 연결 시험은 인프라 문서에서 확인한다. | 인프라, 통역 |
| 9 | 역번역에 쓸 발화는 방에 들어올 때 필수인 AI 처리 동의로 30분 보관한다. [PP-39에서 구현하며 담당자 확인 대기](../features/PP-39.md#4-최종-결정과-선택-이유) | '통역 확인 요청' 보정, 동의 화면 |
| 10 | 개발 명세는 C가 명령을 인식해 `POST /internal/voice-commands`로 A에 전달하고 A가 해석·권한 확인·실행을 맡는다. 개인 설정은 요청자 기기가 적용한다. 명령하는 원음은 막지 않으며 QA에서 다시 정한다. | 에이전트, 통역 |
| 11 | [임시방 승계](p0/room-friend-dm-file.md#delete-roomsroom_idparticipantsme) 이후 상시 서버 소유권 이전 규칙 | 상시 서버 |
| 12 | '통역 확인 요청'과 데스크톱 앱의 우선순위. PRD 2-2는 P1과 P2, 3-5는 1/6 필수 | 용어집, 통화 화면 |
| 13 | 체험 의견을 받는 방법. PRD 3-5의 필수 항목이지만 기능 목록과 API에 없음. 외부 설문 제안 | 1/6 출시 |

---
