# 열린 안건

<a id="team"></a>

## 네 명이 먼저 맞출 것

**[등급별 확인안](../../CONTRIBUTING.md#승인)**　T1은 담당자 직접 검증, T2는 영향에 따른 알림 또는 확인, T3는 AI 리뷰만 적용한다. [디스코드 합의](../decisions/README.md#discord)는 AI가 해당 MD에 기록한다.

아래 표에는 결정이 필요한 질문만 남긴다. 이미 정한 내용은 원본으로 연결한다.

| 안건 | 누가 무엇을 결정할까? | 제안과 기록 위치 |
|---|---|---|
| MVP와 주간 목표 | 네 명이 필수 사용자 흐름과 이번에 미룰 기능을 어디까지로 볼까? | [전체 기능](../features/README.md)의 누락 확인 후 이번 주·다음 주 목표와 제외 범위를 Jira에 반영 |
| 책임과 대행 | 각 주 담당과 인계받는 사람이 [역할표](responsibilities.md)에 동의하는가? 1/5~1/11 채팅은 누가 대행할까? | 소켓 대행과 채팅 대행을 구분한다. 당사자가 수락한 변경만 노션 역할표에 반영 |
| 통합 QA와 배포 | 여러 기능을 묶은 시나리오를 배포 전후에 누가 끝까지 확인할까? | 검증 이슈 담당자 한 명이 실제 동작을 확인하고 배포 담당자가 버전과 복구를 확인하는 안. 기존 이슈에 이름 지정 |
| 리뷰 회고 | T1·T2에서 추가 논의를 바뀐 부분에 집중했을 때 중복 요청과 누락이 줄었나? | [두 실험 결과](process.md#retro)를 보고 추가로 질문할 범위를 조정한다. |

<a id="review-pilot"></a>

### 12월 29일 리뷰 제안에서 정할 것

- [8개 묶음](../../CONTRIBUTING.md#review-scope)의 호환·복구 기준과 확인자가 맞는가? 워커 담당 확정 후 7번을 유지할지도 정한다.
- 팀 규칙은 상철이 확인할까? 담당자가 자리를 비우거나 한 사람에게 요청이 몰릴 때 대행자는 누구인가?
- 매 PR에서 서로의 기능을 직접 써 볼까, 통합 QA 시간에 모아서 볼까? 작성자의 완료 조건 검증은 유지한다.
- [등급별 확인안](../../CONTRIBUTING.md#승인)을 팀 규칙으로 채택할지 결정한다. 채택 전에는 대상 브랜치의 승인 규칙이 우선한다.

<a id="shared"></a>

## 기능별로 관련자만 결정할 것

[연결 키](../agreements/README.md)로 영향을 받는 범위를 찾는다. 등급은 우선순위나 Jira 상태와 별개다. 아래 T2 예시도 장애가 전체 통역 중단으로 이어지면 T1이다.

| ID | 협의할 사람 | 관련 연결 | 확인할 질문 | 흐름 |
|---|---|---|---|
| A1 | 소희·영민·지호 | [E01](../agreements/README.md#e01) · [E08](../agreements/README.md#e08) · [V15](../agreements/README.md#v15) | T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까? | [입장](entry.md#a1) |
| B2 | 상철·지호·영민 | [V03](../agreements/README.md#v03) · [V07](../agreements/README.md#v07) · [V12](../agreements/README.md#v12) | T2 · 영민의 긴급·취소 판별 기준과 재생 중단 범위를 어디까지 적용할까? | [취소](speech.md#b2) |
| B3 | 네 명 | [V05](../agreements/README.md#v05) · [V06](../agreements/README.md#v06) · [V17](../agreements/README.md#v17) | T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까? | [용어집](terms.md#b3) |
| D2 | 네 명 | [N01](../agreements/README.md#n01) · [N02](../agreements/README.md#n02) · [N03](../agreements/README.md#n03) | T1 · QA에서 써 본 뒤에도 명령하는 원음을 막지 않고 둘까? | [명령](../features/permissions.md#d2) |

### PP-45 모니터링

시험 요약과 압축 파일을 어디에 얼마나 보관할까? [미결정 사항과 보류 조건](../../infra/monitoring/design.md#open-items)

### PP-33 Google 로그인

계정의 AI 처리 동의 저장은 소희, `users` 테이블과 방 입장 변경은 영민의 확인이 필요하다. [미결정 사항과 보류 조건](../features/login/design.md#open-items)

## 담당자가 먼저 실험할 것

| ID | 처리 방식 | 관련 연결 | 확인할 질문 | 흐름 |
|---|---|---|---|
| B1 | 담당 주도 | [V02](../agreements/README.md#v02) | 말끝 판단에서 지호가 무음과 대기 시간을 바꿀 때 금지어 누락과 지연은 어떻게 달라지는가? | [말끝](speech.md#b1) |
| C2 | 담당 주도 | [V10](../agreements/README.md#v10) · [V11](../agreements/README.md#v11) · [V16](../agreements/README.md#v16) | 영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가? | [합성](voice.md#c2) |

## 함께 재현할 장면

| ID | 처리 방식 | 관련 연결 | 확인할 질문 | 흐름 |
|---|---|---|---|
| A3 | 공동 검증 | [E04](../agreements/README.md#e04) · [E05](../agreements/README.md#e05) | 이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가? | [복귀](recovery.md#a3) |
| C3 | 공동 검증 | [V12](../agreements/README.md#v12) · [V13](../agreements/README.md#v13) · [V14](../agreements/README.md#v14) | 원음이 중복되지 않고 실패한 언어만 전환되는가? | [복구](recovery.md#c3) |
| D1 | 공동 검증 | [N15](../agreements/README.md#n15) · [N16](../agreements/README.md#n16) · [N17](../agreements/README.md#n17) · [N18](../agreements/README.md#n18) | 워커 송출과 기기 첫 재생을 분리해 측정했는가? | [측정](speech.md#d1) |

## 기존 기준과 맞출 문서

| ID | 처리 방식 | 관련 연결 | 확인할 질문 | 흐름 |
|---|---|---|---|
| A2 | 문서 정리 | [E02](../agreements/README.md#e02) · [E03](../agreements/README.md#e03) | 소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까? | [인증](entry.md#a2) |
| C1 | 문서 정리 | [V18](../agreements/README.md#v18) | 전용 PUT 기준으로 R034의 복제 변경 예시를 정리했는가? | [목소리](voice.md#c1) |

[결정과 보류를 남기는 방법](../decisions/README.md) · [등급별 리뷰 범위](../COLLABORATION.md)
