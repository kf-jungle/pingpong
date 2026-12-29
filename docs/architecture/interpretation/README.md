# PingPong 실시간 통역 · 팀 연동 가이드

<a id="start"></a>

[서버별 그림 PNG](architecture.png) · [확대용 SVG](architecture.svg) · [공통 JSON](examples.json) · [전체 통역 지도](../voice-flow.md)

## 지금 누구와 무엇을 맞추면 될까?

내 이름 옆에서 작업할 구간을 고른다. [팀 연결 표](../../agreements/README.md)는 **담당자 → 호출 → 입력 → 결과 → 실패 시 조치** 순서다. 각 키의 [타입·값](../../agreements/fields.md)에서 **필드 타입·필수 여부·`null` 허용**, **허용값·범위·단위·기본값**을 확인한다. 워커 안에서 함께 쓰는 함수는 [호출자별 표](01-roles.md#interfaces)를 본다.

| 담당 | 통역을 연결할 때 | 설정·복구·측정이 바뀔 때 |
|---|---|---|
| **지호** · 워커·중계 | [입장·원음](01-roles.md#join) · [인식](01-roles.md#recognition) · [판별](01-roles.md#directive) · [분배](01-roles.md#translation) · [권한](01-roles.md#voice) · [마감](../../agreements/README.md#v16) · [트랙](01-roles.md#playback) | [복귀·퇴장](01-roles.md#recovery) · [상태·측정](01-roles.md#quality) |
| **상철** · 인식·번역 | [인식·용어](01-roles.md#recognition) · [두 표시 유지](01-roles.md#translation) · [PP-150 전송](01-roles.md#stream) | [설정 화면 진입](../../agreements/README.md#e09) · [실패 분류](../../agreements/README.md#n16) · [평가 조건](../../agreements/README.md#n18) |
| **소희** · 음색·TTS 모델 | [입장 설정](01-roles.md#join) · [샘플·음색·권한](01-roles.md#voice) · [합성·대체](01-roles.md#stream) | [소켓 복구](01-roles.md#recovery) · [용어 갱신](../../agreements/README.md#v06) · [상태·재생 보고](01-roles.md#quality) · [배포](../../agreements/README.md#n17) |
| **영민** · 판별·재생 | [입장](01-roles.md#join) · [판별](01-roles.md#directive) · [번역 결과](01-roles.md#translation) · [음색](01-roles.md#voice) · [합성·대체](01-roles.md#stream) · [재생·취소](01-roles.md#playback) | [복귀·퇴장](01-roles.md#recovery) · [용어 저장](../../agreements/README.md#v17) · [송출](../../agreements/README.md#n15) · [부하](../../agreements/README.md#n18) |

**“확킬하지… 마!”가 들어오면** 상철이 원문을 돌려주고 영민이 긴급 여부와 취소 대상을 따로 정한다. 지호가 언어별로 번역을 요청한다. 소희가 결정한 음색으로 영민이 합성을 요청하고, 지호가 청자별 트랙에 연결한다.

## 연동할 때 쓰는 자료

- **입장·연결**　[설정·토큰 E01~E02](../../agreements/README.md#e01) · [인증·복귀 E03~E05](../../agreements/README.md#e03) · [통화·설정 E06~E09](../../agreements/README.md#e06)
- **통역**　[입력·판별·번역 V01~V07](../../agreements/README.md#v01) · [복제·합성·재생 V08~V13](../../agreements/README.md#v08) · [상태·권한·마감·설정 V14~V18](../../agreements/README.md#v14)
- **확장·품질**　[비공개 명령 N01~N03](../../agreements/README.md#n01) · [채널·메시지·파일 N04~N09](../../agreements/README.md#n04) · [통화·권한·제어 N10~N14](../../agreements/README.md#n10) · [측정·배포 N15~N18](../../agreements/README.md#n15)
- [공통 JSON](examples.json)의 `flow`는 한 발화를 영어로 전달하는 예시다. `fallback`은 기본음 대체, `directives`와 `queue_cases`는 정정·취소와 부분 실패를 각각 보여 준다.
- 공용 형식은 [API 명세](../../api/README.md)와 [계약 예시](../../../contracts/README.md)를 따른다. 인계가 달라지면 기준 명세와 [연결 표](../../agreements/README.md)·[필드 표](../../agreements/fields.md)를 함께 확인하고 영향받는 예시와 그림을 [같은 변경에서 갱신](../../README.md#record)한다.

## 팀 확인이 남은 부분

- [열린 안건](../../guide/issues.md)에서 [동의 변경 경합 A1](../../guide/entry.md#a1), [용어 적용 지연 B3](../../guide/terms.md#b3), [비공개 명령 차단 D2](../../features/permissions.md#d2)의 결정 범위와 관련자를 확인한다.
- **지호·상철·영민**　[긴급 지시와 취소 범위 B2](../../guide/speech.md#b2)에서 게임별 긴급 표현과 이미 재생 중인 음성을 중단할 조건을 정한다. 긴급 표시만으로 재생 중인 음성을 끊지 않는다.
- **영민**　[지호가 넘기는 앞말과 재생 상태](https://github.com/kf-jungle/pingpong/pull/217#issuecomment-8187307163)로 직전 발화가 지시였는지 판별하는 안과 [청자별 취소](01-roles.md#playback)·[기본음 1회 대체](01-roles.md#stream) 경계를 확인한다.

그림의 **＋**는 [추가 연결 제안](01-roles.md#extensions)이다. 의성어 원음 전달, 긴 문장 분할, 운율 분석은 후속 범위다. 권한·동의 범위와 외부 전송 조건은 기존 명세를 유지한다.
