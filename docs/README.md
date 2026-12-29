# PingPong 개발 문서

**내 담당부터 보기**　[지호](guide/responsibilities.md#지호) · [상철](guide/responsibilities.md#상철) · [소희](guide/responsibilities.md#소희) · [영민](guide/responsibilities.md#영민)

| 지금 하려는 일 | 확인할 문서 |
|---|---|
| 누가 어디까지 맡는지 확인 | [역할과 등급별 사례](guide/responsibilities.md) → [합의가 필요한 질문](guide/issues.md#shared) |
| 기능 하나 수정 | [기능별 코드와 검증](features/README.md) → [관련 기능과 주고받는 값](agreements/README.md) |
| 두 기능 연결 | [담당자별로 맞출 19가지 입력과 실패 시 동작](agreements/general.md) |
| 설계·구현 중 결정과 번복 | [기능별 의사결정 기록](decisions/README.md#design-log) |
| 구현 전 결정 확인 | [결정 이력](decisions/README.md) · [미정 사항](guide/issues.md) · [기획부터 배포까지](guide/process.md) |
| PR 준비 | [T1·T2·T3 검토 범위](COLLABORATION.md) · [승인 규칙](../CONTRIBUTING.md#승인) |
| 실행과 검증 | [방 입장](room-entry.md) · [합성·재생](tts-playback.md) · [API 연동표](api-integration.md) · [MVP QA](qa-mvp.md) |

[시스템 구성](guide/architecture.md) → [입장](guide/entry.md) → [통역 지도](architecture/voice-flow.md) · [통역 담당자별 바로가기](architecture/interpretation/README.md) → [복구](guide/recovery.md)　·　[화면](wireframe.md) · [API](api/README.md) · [JSON 예시](../contracts/README.md)

<a id="record"></a>

## 디스코드에서 정한 내용은 어디에 쓸까?

**합의가 바꾸는 범위로 한 곳만 고른다.** 아래 링크에서 ‘합의 이력’ 맨 아래에 AI가 [한 줄 형식](decisions/README.md#discord)으로 추가한다. 참여 인원이나 파일 수로 분류하지 않는다.

| 결정 범위 | 실제 기록 위치 | 예시 |
|---|---|---|
| 기능 하나의 내부 동작 | [기능별 이력 8개](features/README.md#records) 중 해당 문서 | 출력 형식이 같은 [TTS 내부 버퍼 조정](features/voice.md#history) |
| 기능 간 약속 | [연결 표 하단](agreements/README.md#history)에 연결 키와 함께 | [V11](agreements/README.md#v11) 합성 중단 후 재생 처리 |
| 팀 전체의 운영 원칙 | [팀 공통 이력](decisions/README.md#history) | 리뷰 면제 조건, 대행 방식 |
| 아직 결론이 없는 질문 | [열린 안건](guide/issues.md) | 철회와 등록이 겹친 경우 최종 검사 위치 |

합의로 실제 동작이 바뀌면 아래 원본도 최신화한다. PR에는 기록 위치를 연결하고, 실행 결과와 미검증 항목을 따로 적는다.

## 작업별로 갱신할 원본

| 내용 | 원본 | 갱신하는 때 |
|---|---|---|
| 제품 의도·아키텍처 결정·개발 역할 | 팀 노션. [역할 근거](guide/responsibilities.md)와 [결정 링크](decisions/README.md)로 찾는다. | 실제 결정이나 담당이 바뀔 때 |
| 기능 동작·예외 | [기능 문서](features/README.md) · [연결 표](agreements/README.md) | 내부 동작이나 인계 책임 변경 시 |
| API 필드·오류·이벤트 | [API 명세](api/README.md) · [JSON 예시](../contracts/README.md) | 규격 변경 시 코드·양쪽 테스트와 같은 PR에 반영 |
| 실제 연동 여부 | [API 연동표](api-integration.md) | 양쪽 통신과 실패 처리 확인 후 결과 갱신 |
| 이번 작업의 계획·완료 조건 | [GitHub 이슈](../.github/ISSUE_TEMPLATE/feature.yml) | 작업 범위가 달라질 때 |
| 현재 담당·일정·우선순위·진행 상태 | Jira | [협업 규칙 6장](../CONTRIBUTING.md#6-이슈와-jira)에 따라 관리 |
| 변경 이유·실행 결과·미검증 항목 | [PR](../.github/pull_request_template.md)과 통합 검증 이슈 | 해당 변경과 검증 시점 |
| [리뷰·설계 회고](guide/process.md#retro) | 기존 GitHub 이슈 댓글, 이슈가 없으면 PR 댓글 | 측정 결과와 결론을 남기고 팀 규칙 변경만 공통 이력에 연결 |
| 중단한 작업 | [인계 양식](handoff/TEMPLATE.md) | 다른 사람이 이어받을 때만 작성하고 완료하면 제거 |

이전 검증 기록　[시안 QA](qa-checklist.md) · [모의 연동](room-contracts.md)　｜　[AI 작업 지침](../AGENTS.md)
