# PingPong 실시간 통역 개발 가이드

2026-12-29 · 개발 초안 v0.4 · 실시간 통역 Agent 한정

[아키텍처 원본 PNG](architecture.png)　[확대용 SVG](architecture.svg)　[입출력 예시 JSON](examples.json)　[전체 통역 지도](../voice-flow.md)

> **⑥ 인식 후 긴급·취소 판정은 영민, ⑨ 합성 전 음색 선택은 소희가 맡는다.**
> 상철이 확정한 원문을 받아 영민이 긴급 여부와 취소 대상을 정한다. 지호가 이 결과로 번역을 요청한다. 소희가 고른 음색으로 영민이 합성을 요청하고, 청자마다 재생 순서를 관리한다.

## 담당자별로 바로 가기

| 담당 | 내 작업부터 보기 | 연동할 때 확인할 것 |
|---|---|---|
| **지호** | [원음 수집과 분배](02-data-flow.md#flow) · [워커 함수](03-functions.md#worker) | [동시 발화와 순번](06-runtime.md#queues) · [장애 복구](07-error-handling.md#failures) |
| **상철** | [STT·번역 함수](03-functions.md#worker) · [GPU 1·2 요청](04-data-contracts.md#gpu1) | [긴급·취소 표시 전달](05-decisions.md#directives) · [용어집](../../features/speech.md#glossary) |
| **소희** | [음색 결정](05-decisions.md#voice) · [GPU 3 요청](04-data-contracts.md#gpu3) | [복제 실패와 기본음](07-error-handling.md#fallback) · [운율 실험](09-open-questions.md#prosody) |
| **영민** | [긴급·취소 판단](05-decisions.md#directives) · [합성 요청](03-functions.md#playback) | [청자별 재생](06-runtime.md#queues) · [중복 재시도 방지](07-error-handling.md#fallback) |

**바로 개발할 때**　[첫 작업과 모의 응답](08-testing.md#start) → [함수 호출 규칙](03-functions.md#calls) → [필드별 타입·기본값](04-data-contracts.md#fields) → [테스트 입력](examples.json)

**연동 문제를 찾을 때**　[상태 전이](02-data-flow.md#states) · [경합](06-runtime.md#races) · [캐시](06-runtime.md#cache) · [시간 배분](07-error-handling.md#budget) · [로그와 오류 코드](07-error-handling.md#logs)

## 주제별 문서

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

**문서 읽는 법**　**Jira 반영**은 업무 경계를 이슈 본문에 기록한 사항이다. **현재 코드**는 [기준 커밋 0e8fd1af](https://github.com/kf-jungle/pingpong/tree/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/ai-worker/interpretation)에서 확인한 동작이다. **개발안**은 팀이 변경할 수 있는 구현 기본값이다. v0.3~0.4에서 보강한 규칙은 별도 표시가 없으면 서버 C 내부의 개발안이다. 공용 규격은 기존 명세를 따른다. **후속**은 비활성으로 시작한다. 이 문서와 그림만으로 배포 상태를 판단하지 않는다.

**v0.4에서 먼저 볼 경계**　[공통 타입과 워커 로그](03-functions.md#handoff) · [순번과 취소 인계](06-runtime.md#handover) · [권한 응답별 동작](07-error-handling.md#access) · [실행 예제와 구현 PR 검사](08-testing.md#start). 지호의 워커 로그 담당은 제안 단계다. 긴급 순서와 발화별 음색 공유는 구현 전 규칙이다.

<details>
<summary>서버별 아키텍처 그림 펼치기</summary>

[![PingPong 실시간 통역 역할 분담과 서버별 처리 흐름](architecture.png)](architecture.png)

</details>

**함께 볼 문서**　[인식과 판별 V02·V03](../../agreements/README.md#v02) · [음색 결정 V09](../../agreements/README.md#v09) · [취소 적용 V12](../../agreements/README.md#v12). 서비스의 입출력은 [API 명세](../../api/README.md)와 [공통 예시](../../../contracts/README.md)를 따른다.
