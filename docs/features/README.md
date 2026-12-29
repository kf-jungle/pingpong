# 기능별로 작업 시작하기

기능부터 찾고 **맡은 동작 → 맞닿은 입출력 → 확인할 장면** 순으로 읽는다. 전체 호출 관계가 필요하면 [①~⑫ 통역 지도](../architecture/voice-flow.md)를 연다. [담당자별 찾기](../generated/README.md)에서는 내가 주도하는 작업과 연결되는 상대를 나눠 볼 수 있다.

## AI와 사람이 함께 쓰는 기준

**기존 약속 안에서 AI가 구현하고 검증한다. 입출력이나 책임이 바뀌면 관련자와 변경점만 확인한다.**

- **그대로인 경우**　모델 최적화, 임계값 실험, 테스트 보강은 기존 권한과 기한 안에서 진행한다. 규격이 같아도 장애가 핵심 흐름 전체로 번지면 [T1](../COLLABORATION.md)으로 검토한다. 예를 들어 첫 음성 조각을 빨리 만드는 일은 [모델](voice/model.md)에서 시작한다.
- **바뀌는 경우**　데이터 형식·오류 의미·사용자 동작·권한·전체 마감이 달라지면 [연결 표](../agreements/README.md)와 기존 결정을 먼저 읽는다. 예를 들어 음성 형식을 바꿀 때는 [호출부](playback/request.md)와 [재생기](playback/README.md)를 함께 검토한다. 근거가 없거나 충돌하는 부분만 질문한다.
- **기록**　기능 문서에는 그 기능만의 동작과 예외를 남긴다. 계획과 완료 조건은 이슈에, 검증 근거는 PR이나 통합 검증 이슈에 둔다. [리뷰와 승인 규칙](../../CONTRIBUTING.md)은 그대로 따른다.

기존 설계와 코드가 다르면 양쪽 근거를 표시하고 [설계 변경 절차](../decisions/README.md)를 적용한다. [업무 흐름](../guide/process.md)은 모든 기능이 공유한다. 기능별 ‘함께 확인할 장면’은 재사용할 예시다. 매번 전체 목록을 채울 필요는 없다.

## 기능 찾아보기

영역 번호는 PRD v1.6 2-2절과 대조하는 용도다. 기능 하나가 여러 책임에 걸칠 수 있다. 2026-12-29 14:43:49 KST 동기화.

| 영역 | 먼저 읽을 문서 | 따로 바꿀 수 있는 부분 | PRD |
|---|---|---|---|
| 진입 | [인증과 계정](identity/README.md) | 게스트·토큰·회원 세션 | 13 |
| 진입 | [파티방과 초대](room/README.md) | [복귀·퇴장](room/recovery.md) | 01 |
| 진입 | [동의와 장치](onboarding/README.md) | 언어·마이크·동의 | 02 |
| 통역 | [통화와 청취](call/README.md) | [개인 통화·화면 공유](call/media.md) | 03·11 |
| 통역 | [통역 워커](interpretation/README.md) | [말끝](interpretation/endpoint.md) · [인식](interpretation/recognition.md) · [번역](interpretation/translation.md) | 04 |
| 통역 | [목소리 샘플](voice/README.md) | [권한과 기본음](voice/access.md) · [TTS 모델](voice/model.md) | 04 |
| 통역 | [재생 큐](playback/README.md) | [합성 요청](playback/request.md) | 04 |
| 게임 AI | [용어집](glossary/README.md) | 용어 교정·버전·매칭 | 05 |
| 게임 AI | [명령과 기록](agent/README.md) | 비공개 입력·명령·권한 | 06 |
| 대화 | [상시 서버](server/README.md) | 서버·채널·초대 | 07 |
| 대화 | [메시지](messaging/README.md) | [텍스트 번역](messaging/translation.md) · [파일](messaging/files.md) | 09 |
| 대화 | [친구와 DM](social/README.md) | 관계·차단·대화방 | 10 |
| 기반 | [권한과 제재](safety/README.md) | [경고·감사](safety/audit.md) | 08·12 |
| 기반 | [소켓과 이벤트](client/README.md) | [공통 화면](client/shell.md) · [앱·오버레이](client/desktop.md) | 14 |
| 기반 | [통역 지연](observability/README.md) | [품질](observability/quality.md) · [부하](observability/load.md) · [배포](observability/deployment.md) | 15 |

## 근거를 구분하는 법

역할 분담표 기준의 작업 길잡이다. 2026-12-29 14:47:12 KST 동기화. 세부 담당은 검토안이며 Jira 배정이나 필수 리뷰어 확정과 무관하다. 특히 P1·P2와 화면 분담은 변경 전에 당사자에게 확인한다.

| 표기 | bb54348에서 확인한 범위 |
|---|---|
| 구현 경로 | 실제 처리 코드와 호출 경로를 읽을 수 있다. 배포 검증 여부는 [연동표](../api-integration.md)에서 별도로 본다. |
| 일부 연결 | 구현과 초안이 섞여 있어 해당 문서에 차이를 적었다. |
| 설계 중심 | 주로 기획·시안·API 선언이다. 검증 장면은 앞으로 확인할 조건이다. |

할 일은 [업무 흐름](../guide/process.md), 기술 명세는 [API](../api/README.md), 데이터 예시는 [계약 파일](../../contracts/README.md), 변경 이유는 [결정 기록 방식](../decisions/README.md)에서 관리한다.
