# PingPong 개발 문서

**내 담당부터 보기**　[지호](guide/responsibilities.md#지호) · [상철](guide/responsibilities.md#상철) · [소희](guide/responsibilities.md#소희) · [영민](guide/responsibilities.md#영민)

| 지금 하려는 일 | 확인할 문서 |
|---|---|
| 누가 어디까지 맡는지 확인 | [역할과 등급별 사례](guide/responsibilities.md) → [합의가 필요한 질문](guide/issues.md#shared) |
| 기능 하나 수정 | [기능별 코드와 검증](features/README.md) → [관련 기능과 주고받는 값](agreements/README.md) |
| 구현 전 결정 확인 | [결정 이력](decisions/README.md) · [미정 사항](guide/issues.md) · [기획부터 배포까지](guide/process.md) |
| PR 준비 | [T1·T2·T3 검토 범위](COLLABORATION.md) · [승인 규칙](../CONTRIBUTING.md#승인) |
| 실행과 검증 | [방 입장](room-entry.md) · [합성·재생](tts-playback.md) · [API 연동표](api-integration.md) · [MVP QA](qa-mvp.md) |

[시스템 구성](guide/architecture.md) → [입장](guide/entry.md) → [통역 지도](architecture/voice-flow.md) → [복구](guide/recovery.md)　·　[화면](wireframe.md) · [API](api/README.md) · [JSON 예시](../contracts/README.md)

## 한 번만 기록하는 곳

| 내용 | 원본 | 갱신하는 때 |
|---|---|---|
| 제품 의도·아키텍처 결정·개발 역할 | 팀 노션. [역할 근거](guide/responsibilities.md)와 [결정 링크](decisions/README.md)로 찾는다. | 실제 결정이나 담당이 바뀔 때 |
| 기능 동작·예외와 연결 규칙 | 기능 MD에 내부 동작, 연결 표에 양쪽 책임, API에 필드와 오류 | 동작이나 형식이 바뀔 때만 해당 부분 수정 |
| 이번 작업의 계획·완료 조건 | [GitHub 이슈](../.github/ISSUE_TEMPLATE/feature.yml) | 작업 범위가 달라질 때 |
| 현재 담당·일정·우선순위·진행 상태 | Jira | [협업 규칙 6장](../CONTRIBUTING.md#6-이슈와-jira)에 따라 관리 |
| 변경 이유·실행 결과·미검증 항목 | [PR](../.github/pull_request_template.md)과 통합 검증 이슈 | 해당 변경과 검증 시점 |
| 중단한 작업 | [인계 양식](handoff/TEMPLATE.md) | 다른 사람이 이어받을 때만 작성하고 완료하면 제거 |

이전 검증 기록　[시안 QA](qa-checklist.md) · [모의 연동](room-contracts.md)　｜　[AI 작업 지침](../AGENTS.md)
