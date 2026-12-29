# PingPong 개발 문서

**[네 명의 책임과 T1·T2·T3](guide/responsibilities.md) · [내 기능에서 시작하기](features/README.md) · [팀 합의가 필요한 항목](guide/issues.md#team)**

내 작업을 골라 그 기능과 직접 연결된 부분만 읽는다. 역할은 팀의 분담을 설명하고, 이번 작업의 담당자와 마감은 Jira에서 확인한다.

## 어떤 문서를 열면 될까?

| 지금 필요한 것 | 먼저 볼 곳 | 더 필요할 때 |
|---|---|---|
| 내 책임과 다른 사람에게 넘기는 지점 | [네 명의 역할과 책임](guide/responsibilities.md) | [담당자별 자동 목록](generated/README.md) |
| 한 기능을 바꿀 때의 영향 | [기능별 설계](features/README.md) | [주고받는 값과 책임](agreements/README.md) · [기능별 연결](generated/dependencies.md) |
| 결정된 내용과 미정인 내용 | [결정 이력](decisions/README.md) | [열린 질문과 검증](guide/issues.md) |
| 작업을 맡기고 검토하기 | [기획부터 배포까지](guide/process.md) | [T1·T2·T3와 사람의 검토 범위](COLLABORATION.md) |
| 실제 사용자 동작 | [화면](wireframe.md) · [시스템 구성](guide/architecture.md) | [입장](guide/entry.md) → [통역 지도](architecture/voice-flow.md) → [복구](guide/recovery.md) |
| 구현과 연결 확인 | [API 명세](api/README.md) · [JSON 예시](../contracts/README.md) | [연동 검증](api-integration.md) · [코드 경로 대조](generated/routes.md) |
| 시연·검증 재현 | [MVP 통합 시나리오](qa-mvp.md) | [1차 QA 기록](qa-checklist.md) · [모의 연동 당시 기준](room-contracts.md) |

## 한 번만 기록하는 곳

| 내용 | 원본 | 갱신하는 때 |
|---|---|---|
| 제품 의도·아키텍처 결정·개발 역할 | 팀 노션. [역할 근거](guide/responsibilities.md)와 [결정 링크](decisions/README.md)로 찾는다. | 실제 결정이나 담당이 바뀔 때 |
| 기능 동작·예외와 연결 규칙 | 기능 MD에 내부 동작, 연결 표에 양쪽 책임, API에 필드와 오류 | 동작이나 형식이 바뀔 때만 해당 부분 수정 |
| 이번 작업의 계획·완료 조건 | [GitHub 이슈](../.github/ISSUE_TEMPLATE/feature.yml) | 작업 범위가 달라질 때 |
| 현재 담당·일정·우선순위·진행 상태 | Jira | [협업 규칙 6장](../CONTRIBUTING.md#6-이슈와-jira)에 따라 관리 |
| 변경 이유·실행 결과·미검증 항목 | [PR](../.github/pull_request_template.md)과 통합 검증 이슈 | 해당 변경과 검증 시점 |
| 중단한 작업 | [인계 양식](handoff/TEMPLATE.md) | 다른 사람이 이어받을 때만 작성하고 완료하면 제거 |

**사람은 목표와 예외를 판단하고 결과를 승인한다.** AI는 기존 근거를 찾아 변경안과 검증 결과를 정리한다. [공통 지침](../AGENTS.md)은 세션마다 적용하며 [자동 생성 문서](guide/maintenance.md)는 직접 편집하지 않는다.
