# 상철의 작업과 연결

> [기능](../../features/README.md) · [연결](../../agreements/README.md) · [안건](../../guide/issues.md)에서 자동 생성한 검토안이다. 담당자와 연결은 작업을 찾기 위한 안내다. [갱신 방법](../../guide/maintenance.md)

[네 명 전체](../README.md) · [공통 리뷰 기준](../../COLLABORATION.md) · [네 명의 역할표](../../guide/responsibilities.md)

## 변경별 검토 예시 · 제안

- **T1**　최종 인식 누락으로 모든 번역 중단 → 지호와 다음 발화 복구 확인. 비공개 명령 노출 → 지호와 첫 음절 차단, 소희와 개인 응답, 영민과 실행 권한 확인
- **T2**　메시지 번역 오류 의미 변경 → 소희와 원문 유지·실패 표시 확인
- **T3**　번역 평가 문장과 채점 예시 추가

실제 변경의 영향으로 다시 판단한다. 모든 등급에서 팀원 승인이 필요하다.

## 먼저 읽을 작업

| 작업 | 근거 범위 | 연결 상세 |
|---|---|---|
| [비공개 명령과 대화 기록](../../features/agent/README.md) | 설계 중심 | [agent](../dependencies.md#agent) |
| [웹 공통 구조와 화면 진입](../../features/client/shell.md) | 일부 연결 | [client/shell](../dependencies.md#client-shell) |
| [용어집 버전과 오역 교정](../../features/glossary/README.md) | 일부 연결 | [glossary](../dependencies.md#glossary) |
| [음성 인식과 지시 판별](../../features/interpretation/recognition.md) | 일부 연결 | [interpretation/recognition](../dependencies.md#interpretation-recognition) |
| [게임 문맥과 언어별 번역](../../features/interpretation/translation.md) | 구현 경로 | [interpretation/translation](../dependencies.md#interpretation-translation) |
| [메시지와 초대 문구 번역](../../features/messaging/translation.md) | 설계 중심 | [messaging/translation](../dependencies.md#messaging-translation) |
| [통역 정확도와 실패 분류](../../features/observability/quality.md) | 일부 연결 | [observability/quality](../dependencies.md#observability-quality) |
| [상시 서버와 채널](../../features/server/README.md) | 설계 중심 | [server](../dependencies.md#server) |

## 상철 × 지호

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| V02 | [말끝 판단과 발화 ID](../../features/interpretation/endpoint.md) → [음성 인식과 지시 판별](../../features/interpretation/recognition.md) | 발화 ID·PCM·최종 여부 ↔ 인식문 | [B1 · 담당 주도](../../guide/speech.md#b1) |
| V03 | [음성 인식과 지시 판별](../../features/interpretation/recognition.md) → [워커의 발화와 언어 분배](../../features/interpretation/README.md) | 확정 원문·취소 신호 → 대상 발화 ID | [B2 · 공동 합의](../../guide/speech.md#b2) |
| V04 | [워커의 발화와 언어 분배](../../features/interpretation/README.md) → [게임 문맥과 언어별 번역](../../features/interpretation/translation.md) | 원문·대상 언어 → 번역 요청 | — |
| V05 | [용어집 버전과 오역 교정](../../features/glossary/README.md) → [워커의 발화와 언어 분배](../../features/interpretation/README.md) | 방 용어집 버전과 항목 → 발화별 고정 | [B3 · 공동 합의](../../guide/terms.md#b3) |
| N01 | [LiveKit 연결과 화자별 청취](../../features/call/README.md) → [비공개 명령과 대화 기록](../../features/agent/README.md) | 비공개 호출 구간 → 명령 텍스트 | [D2 · 공동 합의](../../guide/process.md#d2) |
| N16 | [통역 정확도와 실패 분류](../../features/observability/quality.md) → [통역 지연과 장애 신호](../../features/observability/README.md) | 실패 구분과 표본 → 지연 해석 | [D1 · 공동 검증](../../guide/speech.md#d1) |

## 상철 × 소희

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| E09 | [웹 공통 구조와 화면 진입](../../features/client/shell.md) → [동의와 입장 전 설정](../../features/onboarding/README.md) | 로그인·초대 진입 → 설정 화면 | — |
| V06 | [용어집 버전과 오역 교정](../../features/glossary/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 용어집 갱신 이벤트 → 화면 반영 | [B3 · 공동 합의](../../guide/terms.md#b3) |
| N03 | [비공개 명령과 대화 기록](../../features/agent/README.md) → [방 소켓과 실시간 이벤트 전달](../../features/client/README.md) | 승인 요청 및 결과 ↔ 개인 응답 | [D2 · 공동 합의](../../guide/process.md#d2) |
| N05 | [상시 서버와 채널](../../features/server/README.md) → [채널과 DM의 공통 메시지](../../features/messaging/README.md) | 채널 ID → 공통 메시지 | — |
| N07 | [채널과 DM의 공통 메시지](../../features/messaging/README.md) → [메시지와 초대 문구 번역](../../features/messaging/translation.md) | 메시지 ID·목표 언어 ↔ 번역 | — |

## 상철 × 영민

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| V07 | [게임 문맥과 언어별 번역](../../features/interpretation/translation.md) → [합성 요청과 실패 처리](../../features/playback/request.md) | 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 | [B2 · 공동 합의](../../guide/speech.md#b2) |
| V17 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [용어집 버전과 오역 교정](../../features/glossary/README.md) | 방 키와 버전 ↔ 용어집 갱신 | [B3 · 공동 합의](../../guide/terms.md#b3) |
| N02 | [비공개 명령과 대화 기록](../../features/agent/README.md) → [파티방 생성과 참여자 관리](../../features/room/README.md) | 방 코드 조회 의도 → 권한 확인된 결과 | [D2 · 공동 합의](../../guide/process.md#d2) |
| N04 | [상시 서버와 채널](../../features/server/README.md) → [파티방 생성과 참여자 관리](../../features/room/README.md) | 상시 음성 채널 → 기존 입장 함수 | — |
| N11 | [멤버·역할·제재와 권한](../../features/safety/README.md) → [상시 서버와 채널](../../features/server/README.md) | 역할별 권한 → 채널 접근 | — |
| N18 | [부하와 사용량 측정](../../features/observability/load.md) → [통역 정확도와 실패 분류](../../features/observability/quality.md) | 발화·청자 조합 → 평가 조건 | [D1 · 공동 검증](../../guide/speech.md#d1) |

## 관련 안건 전체

- [B2 · 공동 합의](../../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까? (상철 · 지호 · 영민)
- [B3 · 공동 합의](../../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까? (상철 · 지호 · 소희 · 영민)
- [D2 · 공동 합의](../../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까? (지호 · 상철 · 영민 · 소희)
- [B1 · 담당 주도](../../guide/speech.md#b1)　말끝 판단에서 지호가 무음과 대기 시간을 바꿀 때 금지어 누락과 지연은 어떻게 달라지는가? (지호 · 상철)
- [D1 · 공동 검증](../../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가? (영민 · 지호 · 상철 · 소희)
