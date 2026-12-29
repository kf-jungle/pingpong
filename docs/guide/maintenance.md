# PingPong 개발 문서

## 지금 맡은 기능 확인

[담당자별 목록](../generated/README.md)에서 내 기능을 열고 [기능별 연결](../generated/dependencies.md)에서 상대 담당자와 관련 안건을 확인한다.

## 무엇이 바뀌었을 때 손볼까?

평소에는 [이슈와 PR](process.md)로 끝낸다. 영구적으로 달라진 사실만 아래 원본에 반영한다. AI가 원본과 색인의 차이를 찾고, 사람은 달라진 동작과 권한을 검토한다.

| 변경 | 원본에서 바꿀 곳 |
|---|---|
| 기존 기능 내부 동작 | [해당 기능](../features/README.md)의 결과·예외·검증 장면 중 실제로 달라진 부분 |
| 기능 추가·이관 | 해당 기능 MD의 `owner`와 `coverage`, 기능 목록과 [담당 영역](responsibilities.md)의 작업 문서 링크. 확정한 역할 변경은 노션과 대조한다. |
| 전달값이나 책임 | [연결 표](../agreements/README.md)의 해당 키. 필드·오류 상세는 [API](../api/README.md)와 [예시](../../contracts/README.md)에 둔다. |
| 결정·보류 | [열린 안건](issues.md)과 [결정 이력](../decisions/README.md). 기존 키는 유지하고 상세 설명에 소문자 ID 앵커를 둔다. |
| 통역 흐름 변화 | 해당 단계의 Mermaid와 [통역 지도](../architecture/voice-flow.md)의 코드 대조 내용. 비교한 커밋을 표시한다. |

## 색인 확인

이번 PR의 색인은 로컬에서 생성한 검토용 사본이다. 생성 도구는 포함하지 않는다. 내용이 다르면 기능과 연결 표를 우선하고 PR에 갱신할 항목을 남긴다.
