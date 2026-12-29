# PingPong 실시간 통역 개발 가이드

<a id="start"></a>

## 어디까지 읽으면 될까?

**내 이름 옆의 ‘필수’ 링크 중 지금 작업하는 구간만 읽는다.** 각 링크는 [01 역할과 인계](01-roles.md) 안에서 함께 일하는 사람, 주고받는 값, 연동이 맞는지 확인할 예시로 이어진다.

| 담당 | 필수 · 함께 맞출 부분 | 참고 · 구현할 때 필요하면 |
|---|---|---|
| **지호** · 워커·중계 | [입장](01-roles.md#join) · [인식](01-roles.md#recognition) · [판별](01-roles.md#directive) · [번역](01-roles.md#translation) · [음색 권한](01-roles.md#voice) · [재생·취소](01-roles.md#playback) | [워커 함수](03-functions.md#worker) · [상태 전이](02-data-flow.md#states) · [장애 복구](07-error-handling.md#failures) |
| **상철** · 인식·번역 | [인식](01-roles.md#recognition) · [번역](01-roles.md#translation) · [PP-150 전송만](01-roles.md#stream) | [인식 요청](04-data-contracts.md#gpu1) · [번역 요청](04-data-contracts.md#gpu2) · [용어집](../../features/speech.md#glossary) |
| **소희** · 음색·TTS 모델 | [입장 설정](01-roles.md#join) · [음색·권한](01-roles.md#voice) · [합성·대체](01-roles.md#stream) | [음색 판단](05-decisions.md#voice) · [GPU 3 입력](04-data-contracts.md#gpu3) · [복제 실패](07-error-handling.md#fallback) |
| **영민** · 판별·재생 | [입장](01-roles.md#join) · [판별](01-roles.md#directive) · [번역 결과](01-roles.md#translation) · [음색](01-roles.md#voice) · [합성·대체](01-roles.md#stream) · [재생·취소](01-roles.md#playback) | [판별 예시](05-decisions.md#directives) · [재생 순서](06-runtime.md#queues) · [취소 경합](06-runtime.md#races) |

**읽기를 마치는 기준**　상대에게 넘길 값과 실패했을 때 누가 멈추거나 다시 요청할지 설명할 수 있으면 된다. 02~09는 필요한 부분만 찾아본다.

- **함께 맞춘다**　호출 시점과 입출력, 권한·마감, 취소·재시도 범위, 청자에게 실제로 들리는 결과. [공식 API](../../api/README.md)와 [연결 표](../../agreements/README.md)가 기준이다.
- **담당자가 정한다**　같은 결과를 내는 내부 함수명, 자료구조, 처리 순서의 세부 구현, 캐시 저장 방식, 개별 테스트 구성. 다른 담당자에게 전달되는 값이나 동작이 달라지면 해당 인계 구간을 함께 검토한다.

[아키텍처 PNG](architecture.png)　[확대용 SVG](architecture.svg)　[입출력 예시 JSON](examples.json)　[전체 통역 지도](../voice-flow.md)

<details>
<summary>참고 · 전체 목차와 구현 예시 찾기</summary>

| 문서 | 여기서 답하는 질문 |
|---|---|
| <a id="roles"></a>[01 역할과 인계](01-roles.md) | 각자 무엇을 결정하고 누구에게 넘기나요? |
| [02 데이터 흐름](02-data-flow.md) | 한 발화가 영어 청자 두 명과 일본어 청자 한 명에게 어떻게 전달되나요? |
| <a id="functions"></a>[03 함수와 파일](03-functions.md) | 어느 파일에서 어떤 함수를 호출하나요? |
| <a id="identity"></a><a id="network"></a>[04 데이터와 API](04-data-contracts.md) | 서버 C 안의 값과 HTTP 요청은 어떻게 다른가요? |
| <a id="directives"></a><a id="voice"></a>[05 판단 규칙](05-decisions.md) | “확킬하지 마!”는 언제 취소로 판단하나요? 어떤 음색을 쓰나요? |
| <a id="queues"></a>[06 동시 처리](06-runtime.md) | 발화가 겹치거나 한 사람만 통역을 끄면 어떻게 되나요? |
| [07 장애와 재시도](07-error-handling.md) | 어느 단계에서 다시 요청하고 언제 멈추나요? |
| <a id="testing"></a>[08 테스트](08-testing.md) | 각자 어떤 입력으로 확인하고 무엇을 비교하나요? |
| [09 합의와 실험](09-open-questions.md) | 실제 배포 전에 어떤 결정을 내려야 하나요? |

**구현을 시작할 때**　[첫 작업과 모의 응답](08-testing.md#start) · [함수 호출 규칙](03-functions.md#calls) · [필드별 타입과 기본값](04-data-contracts.md#fields) · [테스트 입력](examples.json)

**연동 문제를 찾을 때**　[동시성](06-runtime.md#races) · [캐시](06-runtime.md#cache) · [시간 배분](07-error-handling.md#budget) · [로그와 오류 코드](07-error-handling.md#logs)

</details>

<details>
<summary>서버별 아키텍처 그림 펼치기</summary>

[![PingPong 실시간 통역 역할 분담과 서버별 처리 흐름](architecture.png)](architecture.png)

</details>

**문서 범위**　2026-12-29 · 실시간 통역 Agent 개발 초안 v0.4. **필수**는 이번 분담안에서 서로 맞출 항목이다. **현재 코드**는 [기준 커밋 0e8fd1af](https://github.com/kf-jungle/pingpong/tree/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/ai-worker/interpretation)의 동작이다. **개발안**은 구현 참고용이며 **후속**은 기본 비활성이다. 지호의 워커 로그 담당은 [확인 전](09-open-questions.md#verify)이다.
