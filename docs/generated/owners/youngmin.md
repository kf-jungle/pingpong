# 영민의 작업과 연결

> [기능](../../features/README.md) · [연결](../../agreements/README.md) · [안건](../../guide/issues.md)에서 자동 생성한 검토안이다. 담당자와 연결은 작업을 찾기 위한 안내다. [갱신 방법](../../guide/maintenance.md)

[네 명 전체](../README.md) · [공통 리뷰 기준](../../COLLABORATION.md) · [네 명의 역할표](../../guide/responsibilities.md)

## 변경별 검토 예시 · 제안

- **T1**　한 합성 실패로 이후 모든 재생 정지 → 소희와 실패 뒤 다음 발화 재생 확인. 멤버 권한 변경 → 상철과 채널 접근, 소희와 메시지 차단 확인
- **T2**　복귀 알림 순서 변경 → 지호와 이전 연결 종료, 소희와 재구독 순서 확인
- **T3**　동작을 유지하며 DM 중복 수신 테스트 보강

실제 변경의 영향으로 다시 판단한다. 모든 등급에서 팀원 승인이 필요하다.

## 먼저 읽을 작업

| 작업 | 근거 범위 | 연결 상세 |
|---|---|---|
| [일반 파일 업로드와 접근 권한](../../features/messaging/files.md) | 설계 중심 | [messaging/files](../dependencies.md#messaging-files) |
| [부하와 사용량 측정](../../features/observability/load.md) | 설계 중심 | [observability/load](../dependencies.md#observability-load) |
| [청자별 재생과 취소](../../features/playback/README.md) | 구현 경로 | [playback](../dependencies.md#playback) |
| [합성 요청과 실패 처리](../../features/playback/request.md) | 구현 경로 | [playback/request](../dependencies.md#playback-request) |
| [파티방 생성과 참여자 관리](../../features/room/README.md) | 일부 연결 | [room](../dependencies.md#room) |
| [방 복귀와 퇴장](../../features/room/recovery.md) | 구현 경로 | [room/recovery](../dependencies.md#room-recovery) |
| [멤버·역할·제재와 권한](../../features/safety/README.md) | 설계 중심 | [safety](../dependencies.md#safety) |
| [친구 관계·차단과 DM](../../features/social/README.md) | 설계 중심 | [social](../dependencies.md#social) |

## 영민 × 지호

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| E02 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [게스트와 방 인증](../../features/identity/README.md) | 확정한 참여자 → 방·통화 토큰 발급 | [A2 · 문서 정리](../../guide/entry.md#a2) |
| E05 | [LiveKit 연결과 화자별 청취](../../features/call/README.md) → [방 복귀와 퇴장](../../features/room/recovery.md) | 사람의 LiveKit 종료 → 자리 유지·퇴장 판단 | [A3 · 공동 검증](../../guide/recovery.md#a3) |
| E06 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [LiveKit 연결과 화자별 청취](../../features/call/README.md) | 참여자 ID·발화 언어 → 통화 연결 | — |
| E07 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [워커의 발화와 언어 분배](../../features/interpretation/README.md) | 방 버전·참여자 → 발화 시작 시점 설정 | — |
| V12 | [워커의 발화와 언어 분배](../../features/interpretation/README.md) → [청자별 재생과 취소](../../features/playback/README.md) | 발화 번호·취소 대상·대체 원음 → 재생 | [B2 · 공동 합의](../../guide/speech.md#b2) · [C3 · 공동 검증](../../guide/recovery.md#c3) |
| V13 | [청자별 재생과 취소](../../features/playback/README.md) → [LiveKit 연결과 화자별 청취](../../features/call/README.md) | 청자별 재생 결과 → 전용 트랙 | [C3 · 공동 검증](../../guide/recovery.md#c3) |
| V16 | [워커의 발화와 언어 분배](../../features/interpretation/README.md) → [합성 요청과 실패 처리](../../features/playback/request.md) | 발화 마감 → 합성 가능 시간 | [C2 · 담당 주도](../../guide/voice.md#c2) |
| N09 | [일반 파일 업로드와 접근 권한](../../features/messaging/files.md) → [게스트와 방 인증](../../features/identity/README.md) | 일반 업로드 결과 → 프로필 | — |
| N10 | [친구 관계·차단과 DM](../../features/social/README.md) → [개인 통화·영상·화면 공유](../../features/call/media.md) | DM과 차단 상태 → 통화 초대 | — |
| N13 | [멤버·역할·제재와 권한](../../features/safety/README.md) → [발언 경고와 감사 기록](../../features/safety/audit.md) | 적용한 제재 → 감사 기록 | — |
| N15 | [청자별 재생과 취소](../../features/playback/README.md) → [통역 지연과 장애 신호](../../features/observability/README.md) | 송출 순번과 기기 보고 → 별도 지연 값 | [D1 · 공동 검증](../../guide/speech.md#d1) |

## 영민 × 상철

| 키 | 제공 → 사용 | 주고받는 것 | 관련 안건 |
|---|---|---|---|
| V07 | [게임 문맥과 언어별 번역](../../features/interpretation/translation.md) → [합성 요청과 실패 처리](../../features/playback/request.md) | 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 | [B2 · 공동 합의](../../guide/speech.md#b2) |
| V17 | [파티방 생성과 참여자 관리](../../features/room/README.md) → [용어집 버전과 오역 교정](../../features/glossary/README.md) | 방 키와 버전 ↔ 용어집 갱신 | [B3 · 공동 합의](../../guide/terms.md#b3) |
| N02 | [비공개 명령과 대화 기록](../../features/agent/README.md) → [파티방 생성과 참여자 관리](../../features/room/README.md) | 방 코드 조회 의도 → 권한 확인된 결과 | [D2 · 공동 합의](../../guide/process.md#d2) |
| N04 | [상시 서버와 채널](../../features/server/README.md) → [파티방 생성과 참여자 관리](../../features/room/README.md) | 상시 음성 채널 → 기존 입장 함수 | — |
| N11 | [멤버·역할·제재와 권한](../../features/safety/README.md) → [상시 서버와 채널](../../features/server/README.md) | 역할별 권한 → 채널 접근 | — |
| N18 | [부하와 사용량 측정](../../features/observability/load.md) → [통역 정확도와 실패 분류](../../features/observability/quality.md) | 발화·청자 조합 → 평가 조건 | [D1 · 공동 검증](../../guide/speech.md#d1) |

## 영민 × 소희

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
- [B2 · 공동 합의](../../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까? (상철 · 지호 · 영민)
- [B3 · 공동 합의](../../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까? (상철 · 지호 · 소희 · 영민)
- [D2 · 공동 합의](../../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까? (지호 · 상철 · 영민 · 소희)
- [C2 · 담당 주도](../../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가? (영민 · 소희 · 지호)
- [A3 · 공동 검증](../../guide/recovery.md#a3)　이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가? (영민 · 소희 · 지호)
- [C3 · 공동 검증](../../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가? (지호 · 영민 · 소희)
- [D1 · 공동 검증](../../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가? (영민 · 지호 · 상철 · 소희)
- [A2 · 문서 정리](../../guide/entry.md#a2)　소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까? (영민 · 지호 · 소희)
