# PingPong 역할과 책임

**누구의 작업인지 찾은 다음, 이번에 바꾸는 동작을 기준으로 열을 고른다.** 이름은 주 담당자, 셀 안의 이름은 해당 변경을 같이 확인할 사람이다. 한 사람이나 기능에 등급을 고정하지 않는다.

## 네 사람의 합의·리뷰 범위 · 검토안

**T1은 실패하면 멈추거나 노출되는 범위, T2는 두 기능 사이에서 바뀌는 결과, T3는 그대로 유지할 동작**을 본다. 아래는 변경 예시다. 각자 맡은 전체 기능은 아래 영역 표에서 찾는다.

| 주 담당 | T1 · 사람이 직접 검토 | T2 · 양쪽이 연동 확인 | T3 · AI가 처리하고 사람이 결과 확인 |
|---|---|---|---|
| [지호](../generated/owners/jiho.md) | 마이크 구독 실패로 모든 통역 중단 → 상철과 인식 입력 복구 확인. 방 토큰 무효화 변경 → 영민과 퇴장 후 재접속 차단, 소희와 소켓 접근 차단 확인 | 말끝 판정 신호 변경 → 상철과 같은 발화의 중간·최종 결과 처리 확인 | 동작을 유지하며 무음 구간 회귀 테스트 보강 |
| [상철](../generated/owners/sangcheol.md) | 최종 인식 누락으로 모든 번역 중단 → 지호와 다음 발화 복구 확인. 비공개 명령 노출 → 지호와 첫 음절 차단, 소희와 개인 응답, 영민과 실행 권한 확인 | 메시지 번역 오류 의미 변경 → 소희와 원문 유지·실패 표시 확인 | 번역 평가 문장과 채점 예시 추가 |
| [소희](../generated/owners/sohee.md) | 공통 음성 형식 오류로 전체 재생 중단 → 영민과 첫 조각부터 재생 확인. 복제 동의 철회 → 영민과 대기열 차단, 지호와 진행 중 발화 중단 범위 확인 | 한 발화만 실패하는 신호 변경 → 영민과 재생·재시도 조건 확인 | 동의 의미를 유지하며 마이크 테스트 화면의 간격 조정 |
| [영민](../generated/owners/youngmin.md) | 한 합성 실패로 이후 모든 재생 정지 → 소희와 실패 뒤 다음 발화 재생 확인. 멤버 권한 변경 → 상철과 채널 접근, 소희와 메시지 차단 확인 | 복귀 알림 순서 변경 → 지호와 이전 연결 종료, 소희와 재구독 순서 확인 | 동작을 유지하며 DM 중복 수신 테스트 보강 |

**사전 합의는 미정이거나 바뀌는 약속에만 필요하다.** T3도 사람의 PR 승인은 유지한다. [등급 판단과 필수 승인 기준](../COLLABORATION.md) · [분담과 대행 합의](issues.md#team) · [일시적 대행](#backup) · [연결 표](../agreements/README.md)

## 네 사람의 영역

### 지호

| 영역 | 책임과 인계 지점 | 작업 문서 |
|---|---|---|
| 통화·복구·화면 공유 | 개인 통화와 화면 공유를 연결하고 장애가 나도 원음을 유지한다. 방 자리는 영민이 관리한다. | [LiveKit 연결과 화자별 청취](../features/call/README.md) · [개인 통화·영상·화면 공유](../features/call/media.md) |
| 통역 워커·지연 측정 | 말끝을 정하고 언어별로 분배한다. 워커 송출과 기기 재생 시점을 구분한다. | [워커의 발화와 언어 분배](../features/interpretation/README.md) · [말끝 판단과 발화 ID](../features/interpretation/endpoint.md) · [통역 지연과 장애 신호](../features/observability/README.md) |
| 로그인·계정·프로필 | 게스트·회원 인증과 방 토큰을 검증한다. 파일 업로드는 영민이 제공한다. | [게스트와 방 인증](../features/identity/README.md) |
| Spring·보안·GPU·감사 | 공통 인증과 오류 처리, 보안 그룹·시크릿·GPU 실행 환경, 발언 경고와 감사 기록을 맡는다. | [발언 경고와 감사 기록](../features/safety/audit.md) · [통역 지연과 장애 신호](../features/observability/README.md) |

### 상철

| 영역 | 책임과 인계 지점 | 작업 문서 |
|---|---|---|
| 인식·번역·게임 용어 | 음성·메시지·초대 문구의 의미를 보존한다. 게임 목록과 용어 교정까지 맡고 메시지 표시는 소희에게 넘긴다. | [음성 인식과 지시 판별](../features/interpretation/recognition.md) · [게임 문맥과 언어별 번역](../features/interpretation/translation.md) · [용어집 버전과 오역 교정](../features/glossary/README.md) · [메시지와 초대 문구 번역](../features/messaging/translation.md) |
| AI 명령·기록·봇 | 명령을 해석하고 권한 있는 기능에 실행을 요청한다. 호출 감지는 지호가 맡는다. | [비공개 명령과 대화 기록](../features/agent/README.md) |
| 상시 서버·채널·초대 | 서버·카테고리·채널과 서버 초대를 관리한다. 음성방 입장은 영민의 함수를 쓴다. | [상시 서버와 채널](../features/server/README.md) |
| React·품질 평가 | 공용 화면 구조, 평가 자동화, 실패 분류와 체험 의견 수집을 맡는다. | [웹 공통 구조와 화면 진입](../features/client/shell.md) · [통역 정확도와 실패 분류](../features/observability/quality.md) |

### 소희

| 영역 | 책임과 인계 지점 | 작업 문서 |
|---|---|---|
| 목소리 등록·복제·TTS | 녹음 등록과 사용 권한, 음색 ID와 합성 모델을 맡는다. 요청·재생은 영민이 담당한다. | [목소리 샘플 등록과 삭제](../features/voice/README.md) · [복제 권한과 기본 목소리](../features/voice/access.md) · [TTS 모델과 음성 조각](../features/voice/model.md) |
| 입장 동의·언어·장치 | 동의와 언어를 수집하고 마이크·출력을 확인한다. 방 입장 확정은 영민이 맡는다. | [동의와 입장 전 설정](../features/onboarding/README.md) |
| 채팅·알림·WebSocket | 메시지·반응·채팅 필터·알림과 소켓 전송을 맡는다. 이벤트 의미는 발생시킨 기능에서 정한다. | [채널과 DM의 공통 메시지](../features/messaging/README.md) · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) |
| 데스크톱·배포·모니터링 | 앱과 오버레이, CI/CD, 배포 버전과 서비스 상태를 관리한다. GPU 실행 환경은 지호가 맡는다. | [데스크톱과 오버레이](../features/client/desktop.md) · [배포와 모니터링](../features/observability/deployment.md) |

### 영민

| 영역 | 책임과 인계 지점 | 작업 문서 |
|---|---|---|
| 파티방·입장·복귀 | 방 생성과 공개 파티, 초대 코드, 정원, 참여·퇴장을 확정한다. LiveKit 연결 해제는 지호가 맡는다. | [파티방 생성과 참여자 관리](../features/room/README.md) · [방 복귀와 퇴장](../features/room/recovery.md) |
| 합성 요청·재생 큐 | 번역문과 음색 ID를 받아 합성을 요청하고 청자별 순서와 취소를 처리한다. | [합성 요청과 실패 처리](../features/playback/request.md) · [청자별 재생과 취소](../features/playback/README.md) |
| 친구·차단·DM·파일 | DM 참여 관계와 일반 파일·사진·영상 업로드를 맡는다. 메시지 전송과 목소리 샘플은 소희가 맡는다. | [친구 관계·차단과 DM](../features/social/README.md) · [일반 파일 업로드와 접근 권한](../features/messaging/files.md) |
| 권한·제재·DB·Redis·부하 | 멤버 역할과 신고 처리, 공통 DB·Redis 규칙, 사용량·부하 검증을 맡는다. 도메인별 테이블과 키는 담당자가 PR로 추가한다. | [멤버·역할·제재와 권한](../features/safety/README.md) · [부하와 사용량 측정](../features/observability/load.md) |

## 코드와 대조할 때

[Spring 경로 대조표](../generated/routes.md)는 연동표에 별도 행이 없는 경로를 보여 준다. 담당과 구현 상태는 각 기능의 실제 양쪽 호출부에서 확인한다.

- **방 참여 상태**　역할표에서 영민이 참여자 테이블을 관리한다. [동의 동기화](../../backend/src/main/java/com/pingpong/api/consent/RoomConsentSync.java)와 [목소리 동기화](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceSync.java)가 맞물린다. 철회·등록 동시 처리 시 최종 검사 위치는 [A1](entry.md#a1)에서 확인한다.
- **복제 변경**　[기존 설정과 전용 PUT의 분담](voice.md#c1)을 본다.
- **채팅 관리와 감사**　[자동 관리 설정](../../backend/src/main/java/com/pingpong/api/chat/AutomodController.java)은 연동표상 소희 쪽 제안이다. 지호의 경고·감사, 영민의 [신고 처리](../../backend/src/main/java/com/pingpong/api/report/ReportController.java)와 구분한다.

<a id="backup"></a>

## 한시적 대행

노션 1/5~1/11 계획에서 상철은 소희의 배포·입장 설정·데스크톱, 영민은 소켓·목소리·모니터링을 대행한다. 채팅 대행은 해당 표에 명시돼 있지 않다. 상시 담당은 그대로 둔다.

## 근거

팀 역할표 · 2026-12-29 15:14:48 KST 동기화. 역할표의 영역을 아래 작업에 연결했다. 담당 범위는 노션을 따르고 세부 책임과 확인 질문은 코드 `bb54348`을 대조한 검토안이다. 여러 사람이 연결된 경우에도 역할표는 기능·API·테이블 단위로 한 명이 맡도록 정한다.

개인 페이지 동기화 시각은 모두 2026-12-29 KST 기준이다. 지호 15:15:25 · 상철 15:15:30 · 소희 15:15:20 · 영민 15:15:27

[기능별 코드와 테스트](../features/README.md) · [API 연동표](../api-integration.md) · [경로 대조 결과](../generated/routes.md) · [배포](../../infra/README.md) · [서버 공통 구조](../../backend/src/main/java/com/pingpong/api/ApiApplication.java)
