# 02　실시간 통역

<a id="b1"></a>

## B1 · 말끝을 어디에서 끊을까?

```mermaid
flowchart TB
 A["지호 · 화자별 마이크"]:::j --> B["발화 시작 · ID 생성<br/>방 상태와 용어집 고정"]:::j
 B --> C{"무음 0.5초 감지<br/>또는 20초 도달?"}
 C -->|아직| D["음성 누적"] --> C
 C -->|종료| E{"통역할 청자 언어가 있는가?"}
 E -->|없음| F["같은 언어는 원음<br/>불필요한 순번 건너뛰기"]
 E -->|있음| G["상철 · 최종 STT 요청<br/>is_final = true"]:::s
 G --> H{"인식 결과"}
 H -->|빈 발화| I["해당 순번 생략"]
 H -->|실패| J["대체 원음 조건 확인"]:::j
 H -->|텍스트| K["대상 언어별 번역"]:::s
 K --> L["영민 · 합성 요청과 재생"]:::y
 M["ADR · 중간 인식과 무음 결합<br/>대기 한도 검토"]:::q -.-> C
```

**코드와 설계의 차이**　[워커](../../ai-worker/interpretation/worker.py)는 VAD와 길이 상한을 사용합니다. [미완성 문장 판별](../../ai-worker/interpretation/end_of_speech.py)은 이 경로에서 호출되지 않습니다. 합성음이 만들어지는 대로 재생해도 잘린 원문은 복원되지 않습니다.

**확인 방법**　“확킬하지 … 마”에서 0.3초·0.6초·1초씩 쉬고 금지 표현 누락과 첫 소리 지연을 함께 기록합니다. 지호가 실험을 주도합니다. 상철과는 발화 ID, 중간·최종 신호의 의미가 달라질 때 맞춥니다.

<a id="b2"></a>

## B2 · 다른 화자의 말까지 취소하지 않으려면

아래 그림은 기존 코드에 취소 신호를 직접 넣은 경우입니다. [새 분담안](../architecture/interpretation/05-decisions.md#directives)에서는 상철이 확정 원문을, 지호가 직전 발화 후보를 제공하고 영민이 번역 전에 긴급·취소 여부와 대상 ID를 정합니다. 현재 [STT](../../ai-worker/interpretation/stages/stt.py)는 실제·모의 결과에서 두 플래그를 false로 생성합니다. 신호 생성부터 검증해야 합니다.

```mermaid
sequenceDiagram
 participant S as 상철 · 최종 인식
 participant W as 지호 · 워커
 participant P as 영민 · 재생기
 S->>W: A의 진입 지시 u1
 W->>P: 번역 완료 후 u1 제출
 S->>W: B의 엄호 지시 u2
 W->>P: u2 제출
 S-->>W: A의 취소 u3 (is_cancel=true 가정)
 W->>W: A의 직전 발화 u1만 취소 표시
 W->>P: cancel(u1)
 P->>P: u1 대기 또는 재생 중단, u2 유지
 Note over W,P: 뒤늦게 완료된 u1 번역은 건너뜀
```

**세 명이 합의할 사항**　긴급 발화가 번역 대기, 합성 대기, 현재 재생 중 어디까지 앞설지 정합니다. “취소하지 말고 계속 가자”는 취소 신호가 되면 안 됩니다.

<a id="d1"></a>

## D1 · 지연 측정의 끝

```mermaid
flowchart LR
 a["실제 말끝"] --> b["종료 감지"] --> c["STT와 번역"] --> d["합성과 큐"] --> e["워커 송출"] --> f["기기 첫 재생"]
 e -.-> g["현재 워커 로그"]
 f -.-> h["기기 보고 별도 검증"]
```

워커 송출 시간과 기기 첫 재생 시간을 분리합니다. 언어 방향·화자 수·표본 수·배포 커밋을 남기고 미재생과 보고 누락을 구분합니다.

[지연 로그](../../ai-worker/interpretation/latency.py) · [기기 보고](../../ai-worker/interpretation/playback_report.py) · [인식과 번역 규칙](../api/stt-translation.md) · [평가 시나리오](../qa-mvp.md)
