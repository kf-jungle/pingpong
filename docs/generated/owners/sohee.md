# 소희의 작업과 연결

> [기능](../../features/README.md) · [연결](../../agreements/README.md) · [안건](../../guide/issues.md)에서 자동 생성한 검토안이다. 담당자와 연결은 작업을 찾기 위한 안내다. [갱신 방법](../../guide/maintenance.md)

[네 명 전체](../README.md) · [공통 리뷰 기준](../../COLLABORATION.md) · [네 명의 역할표](../../guide/responsibilities.md)

## 변경별 검토 예시 · 제안

- **T1**　공통 음성 형식 오류로 전체 재생 중단 → 영민과 첫 조각부터 재생 확인. 복제 동의 철회 → 영민과 대기열 차단, 지호와 진행 중 발화 중단 범위 확인
- **T2**　한 발화만 실패하는 신호 변경 → 영민과 재생·재시도 조건 확인
- **T3**　동의 의미를 유지하며 마이크 테스트 화면의 간격 조정

실제 변경의 영향으로 다시 판단한다. 모든 등급에서 팀원 승인이 필요하다.

## 먼저 읽을 작업

| 작업 | 근거 범위 | 연결 상세 |
|---|---|---|
| [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 일부 연결 | [client](../dependencies.md#client) |
| [데스크톱과 오버레이](../../features/client/desktop.md) | 설계 중심 | [client/desktop](../dependencies.md#client-desktop) |
| [채널과 DM의 공통 메시지](../../features/messaging/README.md) | 설계 중심 | [messaging](../dependencies.md#messaging) |
| [배포와 모니터링](../../features/observability/deployment.md) | 구현 경로 | [observability/deployment](../dependencies.md#observability-deployment) |
| [동의와 입장 전 설정](../../features/onboarding/README.md) | 구현 경로 | [onboarding](../dependencies.md#onboarding) |
| [목소리 샘플 등록과 삭제](../../features/voice/README.md) | 구현 경로 | [voice](../dependencies.md#voice) |
| [복제 권한과 기본 목소리](../../features/voice/access.md) | 구현 경로 | [voice/access](../dependencies.md#voice-access) |
| [TTS 모델과 음성 조각](../../features/voice/model.md) | 구현 경로 | [voice/model](../dependencies.md#voice-model) |

## 소희 × 지호

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| E03 | [게스트와 방 인증](../../features/identity/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 토큰 검증 → 소켓 인증 결과 | [A2 · 문서 정리](../../guide/entry.md#a2) |
| V14 | [워커의 발화와 언어 분배](../../features/interpretation/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 화자별 통역 상태 → 장애 안내 | [C3 · 공동 검증](../../guide/recovery.md#c3) |
| V15 | [복제 권한과 기본 목소리](../../features/voice/access.md) → [워커의 발화와 언어 분배](../../features/interpretation/README.md) | 복제 사용 가능 여부 → 워커 허용 범위 | [A1 · 공동 합의](../../guide/entry.md#a1) |
| V18 | [LiveKit 연결과 화자별 청취](../../features/call/README.md) → [복제 권한과 기본 목소리](../../features/voice/access.md) | 통화 설정과 복제 변경 경로 구분 | [C1 · 문서 정리](../../guide/voice.md#c1) |
| N14 | [데스크톱과 오버레이](../../features/client/desktop.md) → [LiveKit 연결과 화자별 청취](../../features/call/README.md) | 단축키 → 개인 음량·원음 제어 | — |
| N17 | [배포와 모니터링](../../features/observability/deployment.md) → [통역 지연과 장애 신호](../../features/observability/README.md) | 배포 커밋과 GPU 환경 → 측정 대상 식별 | [D1 · 공동 검증](../../guide/speech.md#d1) |

## 소희 × 상철

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| E09 | [웹 공통 구조와 화면 진입](../../features/client/shell.md) → [동의와 입장 전 설정](../../features/onboarding/README.md) | 로그인·초대 진입 → 설정 화면 | — |
| V06 | [용어집 버전과 오역 교정](../../features/glossary/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 용어집 갱신 이벤트 → 화면 반영 | [B3 · 공동 합의](../../guide/terms.md#b3) |
| N03 | [비공개 명령과 대화 기록](../../features/agent/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 승인 요청 및 결과 ↔ 개인 응답 | [D2 · 공동 합의](../../guide/process.md#d2) |
| N05 | [상시 서버와 채널](../../features/server/README.md) → [채널과 DM의 공통 메시지](../../features/messaging/README.md) | 채널 ID → 공통 메시지 | — |
| N07 | [채널과 DM의 공통 메시지](../../features/messaging/README.md) → [메시지와 초대 문구 번역](../../features/messaging/translation.md) | 메시지 ID·목표 언어 ↔ 번역 | — |

## 소희 × 영민

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| E01 | [동의와 입장 전 설정](../../features/onboarding/README.md) → [파티방 생성과 참여자 관리](../../features/room/README.md) | 동의·약관 버전·언어 → 입장 요청 | [A1 · 공동 합의](../../guide/entry.md#a1) |
| E04 | [방 복귀와 퇴장](../../features/room/recovery.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 복귀한 세션 → 방 상태 재조회 | [A3 · 공동 검증](../../guide/recovery.md#a3) |
| E08 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [복제 권한과 기본 목소리](../../features/voice/access.md) | 참여자·샘플 동의 ↔ 복제 사용 상태 | [A1 · 공동 합의](../../guide/entry.md#a1) |
| V09 | [복제 권한과 기본 목소리](../../features/voice/access.md) → [합성 요청과 실패 처리](../../features/playback/request.md) | 허용된 음색·기본음 ID → 합성 요청 | — |
| V10 | [합성 요청과 실패 처리](../../features/playback/request.md) → [TTS 모델과 음성 조각](../../features/voice/model.md) | 요청·마감 ↔ 음성 조각과 실패 신호 | [C2 · 담당 주도](../../guide/voice.md#c2) |
| V11 | [TTS 모델과 음성 조각](../../features/voice/model.md) → [청자별 재생과 취소](../../features/playback/README.md) | 24 kHz 모노 PCM16·완료·도중 실패 → 재생 큐 | [C2 · 담당 주도](../../guide/voice.md#c2) |
| N06 | [친구 관계·차단과 DM](../../features/social/README.md) → [채널과 DM의 공통 메시지](../../features/messaging/README.md) | DM 참여 관계 → 공통 메시지 | — |
| N08 | [일반 파일 업로드와 접근 권한](../../features/messaging/files.md) → [채널과 DM의 공통 메시지](../../features/messaging/README.md) | 일반 파일 식별자 → 첨부 | — |
| N12 | [멤버·역할·제재와 권한](../../features/safety/README.md) → [채널과 DM의 공통 메시지](../../features/messaging/README.md) | 권한 결과 → 편집·삭제 허용 | — |

## 관련 안건 전체

- [A1 · 공동 합의](../../guide/entry.md#a1)　T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까? (소희 · 영민 · 지호)
- [B3 · 공동 합의](../../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까? (상철 · 지호 · 소희 · 영민)
- [D2 · 공동 합의](../../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까? (지호 · 상철 · 영민 · 소희)
- [C2 · 담당 주도](../../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가? (영민 · 소희 · 지호)
- [A3 · 공동 검증](../../guide/recovery.md#a3)　이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가? (영민 · 소희 · 지호)
- [C3 · 공동 검증](../../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가? (지호 · 영민 · 소희)
- [D1 · 공동 검증](../../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가? (영민 · 지호 · 상철 · 소희)
- [A2 · 문서 정리](../../guide/entry.md#a2)　소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까? (영민 · 지호 · 소희)
- [C1 · 문서 정리](../../guide/voice.md#c1)　전용 PUT 기준으로 R034의 복제 변경 예시를 정리했는가? (지호 · 소희)
