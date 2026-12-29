# 04　방 용어 교정

<a id="b3"></a>

## B3 · 저장된 용어가 언제 들릴까?

```mermaid
sequenceDiagram
 participant F as 소희 · 화면과 소켓
 participant A as 상철 · 용어 API
 participant R as 영민 · 저장 규칙
 participant W as 지호 · 워커
 W->>W: 발화 1 시작, v7 보관
 F->>A: R044 교정 미리보기
 A-->>F: 적용 예상 결과
 F->>A: R043 방 용어 등록
 A->>R: 방 잠금 후 용어와 새 버전 저장
 alt 커밋과 Redis 반영 성공
 R-->>F: W05 glossary.updated
 W->>R: 새 방 상태 읽기
 W->>W: 발화 2 시작, v8 사용
 else DB 확정 뒤 Redis 반영 실패
 A->>R: 최신 상태 재조회와 제한된 재시도
 Note over F,W: 화면의 저장 성공과 워커의 적용은 별도 확인
 end
```

버전 7과 8은 설명용입니다. 첫 발화 도중에 용어를 바꿔도 인식과 번역이 서로 다른 버전을 쓰지 않아야 합니다.

| 적용 위치 | 같은 용어를 사용하는 이유 |
|---|---|
| [STT](../../ai-worker/interpretation/stages/stt.py) | 설정이 켜져 있으면 화자 언어의 단어를 인식 힌트로 전달 |
| [번역](../../ai-worker/interpretation/stages/translation.py) | 원문과 목표 언어의 용어쌍을 찾아 번역에 반영 |

**결정할 점**　워커가 최신 상태를 읽지 못할 때 이전 버전 사용을 허용할지, 사용자에게 적용 지연을 표시할지 정합니다. Redis 쓰기는 API 서버에만 둡니다.

[방 상태 갱신과 재시도](../room-entry.md) · [용어 계약](../api/p0/glossary-server-translation.md) · [워커](../../ai-worker/interpretation/worker.py)
