# PingPong 실시간 통역 · 팀 연동 가이드

<a id="start"></a>

[서버별 그림 PNG](architecture.png) · [확대용 SVG](architecture.svg) · [공통 JSON](examples.json) · [전체 통역 지도](../voice-flow.md)

## 지금 누구와 무엇을 맞추면 될까?

내 이름 옆에서 작업 중인 구간만 연다. [역할과 인계](01-roles.md)에서 **누가 어떤 값을 넘기는지, 실패하면 누가 멈추거나 다시 요청하는지** 확인하면 된다.

| 담당 | 함께 맞출 구간 |
|---|---|
| **지호** · 워커·중계 | [입장](01-roles.md#join) · [인식](01-roles.md#recognition) · [판별](01-roles.md#directive) · [번역](01-roles.md#translation) · [음색 권한](01-roles.md#voice) · [재생·취소](01-roles.md#playback) |
| **상철** · 인식·번역 | [인식](01-roles.md#recognition) · [번역](01-roles.md#translation) · [PP-150 전송만](01-roles.md#stream) |
| **소희** · 음색·TTS 모델 | [입장 설정](01-roles.md#join) · [음색·권한](01-roles.md#voice) · [합성·대체](01-roles.md#stream) |
| **영민** · 판별·재생 | [입장](01-roles.md#join) · [판별](01-roles.md#directive) · [번역 결과](01-roles.md#translation) · [음색](01-roles.md#voice) · [합성·대체](01-roles.md#stream) · [재생·취소](01-roles.md#playback) |

**“확킬하지… 마!”가 들어오면** 상철이 원문을 돌려주고 영민이 긴급 여부와 취소 대상을 따로 정한다. 지호가 언어별로 번역을 요청한다. 소희가 결정한 음색으로 영민이 합성을 요청하고, 지호가 청자별 트랙에 연결한다.

## 연동할 때 쓰는 자료

- [서로 호출하는 함수](01-roles.md#interfaces)에서 입출력을 확인한다. [공통 JSON](examples.json)의 `flow`는 한 발화를 영어로 전달하는 예시다. `fallback`은 기본음 대체, `directives`와 `queue_cases`는 정정·취소와 부분 실패를 각각 보여 준다.
- 공용 형식은 [API 명세](../../api/README.md)와 [계약 예시](../../../contracts/README.md)를 따른다. 인계가 달라지면 [해당 연결 표](../../agreements/README.md), 송수신 예시와 그림을 [같은 변경에서 갱신](../../README.md#record)한다.

## 팀 확인이 남은 부분

- **지호·상철·영민**　[긴급 지시와 취소 범위 B2](../../guide/speech.md#b2)에서 게임별 긴급 표현과 이미 재생 중인 음성을 중단할 조건을 정한다. 긴급 표시만으로 재생 중인 음성을 끊지 않는다.
- **지호·상철**　[인식·번역 공통 로그](https://github.com/kf-jungle/pingpong/pull/217#issuecomment-8185963480)는 순번과 남은 시간을 아는 워커가 기록하는 안이다. 지호의 담당 확인이 남았다.

그림의 **＋**는 추가 제안이다. 의성어 원음 전달, 긴 문장 분할, 운율 분석은 후속 범위다. 권한·동의 범위와 외부 전송 조건은 기존 명세를 유지한다.
