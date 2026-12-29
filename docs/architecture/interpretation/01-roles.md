# 01 · 역할과 인계 지점

[담당자별 필수 범위](README.md#start)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

**분담안**　그림의 번호로 구간을 찾는다. V·E 번호는 [팀 연결 표](../../agreements/README.md)로 이어진다. [직접 호출하는 함수](#interfaces)는 아래에 모았다.

<a id="join"></a>

### ①~④ 입장 설정과 원음 · 소희 → 영민 → 지호

소희가 입장 전 동의·언어 설정을 전달하고 영민이 방 참여와 설정을 확정한다. 지호가 LiveKit 연결과 워커를 준비한다. 서버 A가 방 설정을 쓰고 서버 C는 변경을 구독해 읽는다.

**확인**　참여자 ID와 발화 언어가 일치해야 한다. 통역에 동의한 화자의 원본 마이크만 인식에 넘기고, 통역 트랙은 다시 넣지 않는다. [E06](../../agreements/README.md#e06) · [E07](../../agreements/README.md#e07) · [V01](../../agreements/README.md#v01)

<a id="recognition"></a>

### ⑤⑥ 인식과 용어집 · 지호 ↔ 상철

지호가 화자·발화 ID, 음성 구간, 발화 시작 시점의 언어와 용어를 보낸다. 상철은 같은 ID로 확정 원문 또는 오류를 돌려준다. STT 결과의 `is_urgent`와 `is_cancel`은 모두 `false`다.

**확인**　“확킬하지… 마!”는 한 발화로 넘긴다. 인식에 실패하면 그 발화만 닫고 이전 지시는 유지한다. 발화 중 바뀐 용어는 다음 발화에 적용한다. [V02](../../agreements/README.md#v02) · [V05](../../agreements/README.md#v05)

<a id="directive"></a>

### ⑥ → ⑦ 긴급·취소 판별 · 지호 ↔ 영민

지호가 확정 원문과 같은 화자·연결의 직전 후보를 넘긴다. 영민이 번역 전에 `is_urgent`와 `is_cancel`을 따로 판단해 두 표시와 `cancel_target_id`를 돌려준다. 대상이 없으면 ID는 `null`이다.

**확인**　예시의 “확킬하지 마!”는 긴급이지만 다른 화자의 앞말을 취소하지 않는다. 대상이 확실하면 이전 ID만 취소한다. 정정문은 새 발화로 번역하고, 취소만 요청했다면 여기서 끝낸다. [V03](../../agreements/README.md#v03)

<a id="translation"></a>

### ⑦⑧ 언어별 번역 · 지호·상철·영민

지호가 영민의 우선순위에 따라 상철에게 원문·용어·목표 언어와 긴급·취소 표시를 보낸다. 상철이 발화 ID·언어·두 표시를 유지한 번역문을 반환하면 지호가 영민에게 넘긴다. 금지 의미는 번역 지시문과 시험 문장으로 확인한다.

**확인**　영어 청자 두 명과 일본어 청자 한 명이면 영어·일본어 각 한 건을 요청한다. 일본어만 실패해도 영어는 즉시 합성으로 넘긴다. [V04](../../agreements/README.md#v04) · [V07](../../agreements/README.md#v07)

<a id="voice"></a>

### ⑨ 직전 음색과 권한 · 지호·소희·영민

지호가 현재 연결과 설정을 제공한다. 소희가 동의와 샘플 준비 상태에 따라 발화별 등록음·기본음·중단을 결정해 사용 가능한 ID와 대체 허용 여부를 넘긴다. 영민이 그 결정을 언어별 요청에 적용한다.

**확인**　403이면 합성과 버퍼 원음 재송출을 막는다. 거절 후 시작한 재확인에서 204를 받아도 새 발화부터 허용한다. 409는 복제만 막고 참가·통역 권한이 유효할 때 기본음을 검토한다. 실시간 원음 통화는 유지한다. [V09](../../agreements/README.md#v09) · [V15](../../agreements/README.md#v15)

<a id="stream"></a>

### ⑨⑩ 합성과 기본음 대체 · 영민 ↔ 소희 · 상철은 전송만

영민이 번역문·언어·음색 ID와 남은 시간을 넘긴다. 소희의 모델은 음성 조각과 종료·실패 결과를 보낸다. 상철은 [PP-150 초안 #202](https://github.com/kf-jungle/pingpong/pull/202)에서 두 사람과 24 kHz 모노 PCM16 전송을 맞춘다.

**확인**　복제가 실패하면 소희가 기본음 대체를 허용한 경우에만 영민이 한 번 재요청한다. 첫 조각 전달 전이고 권한·청자·시간이 남아 있어야 한다. 한 조각이라도 전달했으면 다시 합성하지 않는다. [V10](../../agreements/README.md#v10) · [V11](../../agreements/README.md#v11)

<a id="playback"></a>

### ⑪⑫ 재생과 취소 · 지호 ↔ 영민

지호가 발화 순번·마감·청자 상태를 넘기고 영민이 청자별 송출 순서를 정한다. 지호가 전용 트랙에 연결한다. 취소 대상이 정해지면 지호는 넘기기 전 작업을 닫고 영민은 이미 받은 작업을 대상 ID에 한해 한 번만 취소한다. 취소된 발화의 늦은 응답은 재생하지 않는다.

**확인**　분담안에서는 서로 다른 화자의 두 발화가 모두 대기 중이면 긴급 발화를 먼저 보내고 일반 발화도 남긴다. P2만 통역을 꺼도 P3·P4는 계속 듣는다. 재시도해도 마감을 갱신하지 않는다. [V12](../../agreements/README.md#v12) · [V13](../../agreements/README.md#v13) · [V16](../../agreements/README.md#v16)

<a id="interfaces"></a>

## 서로 호출하는 함수

`제안`은 이번 분담안에서 새로 연결할 함수다. 발화·화자 ID는 요청부터 결과까지 유지한다. `directive`와 `voice_plan`은 서버 C 안에서만 쓴다. GPU에는 해당 단계의 [공식 요청](../../api/README.md)만 보낸다.

| 호출자 → 담당자 | 호출 | 상대가 받는 결과 |
|---|---|---|
| 지호 → 상철 | `transcribe(request, audio, *, config, session)` | `SttResult` · 확정 원문 또는 인식 오류 |
| 지호 → 영민 | 제안 · `decide_directive(current, previous, *, rules)` | 게임·발화 언어별 기준을 적용한 `directive` · 진행 여부, 긴급·취소 표시, 이전 ID |
| 지호 → 영민 | 제안 · `priority_key(is_urgent, sequence, segment_seq=0)` | 대기 중인 번역·합성·재생에 공통으로 적용할 순서 |
| 지호 → 상철 | `translate(request, *, config, session)` | `TranslationResult` · 목표 언어별 번역문과 두 표시 또는 오류 |
| 영민 → 소희 | 제안 · `decide_voice(state)` | `voice_plan` · 등록음·기본음·중단과 대체 가능 여부 |
| 영민 → 소희 | 제안 · `decide_fallback(plan, **conditions)` | [`fallback` 예시](examples.json)의 조건을 함께 전달. 대체할 기본음 ID 또는 `None` |
| 지호 → 영민 | `RoomPlayback.submit` 또는 `skip` | 발화 순번·언어마다 번역 결과 인계와 생략 중 하나만 실행 |
| 지호 → 영민 | `RoomPlayback.cancel(utterance_id)` | 이미 인계한 이전 발화 ID만 한 번 취소. 개인 통역 해제는 해당 청자에만 적용 |
| 영민 → 소희 | `VoiceClones.synthesize(request, play, *, default, timeout_ms)` | `play(bytes)`로 PCM을 전달하고 `TtsResult`로 완료·실패를 알림 |

**공용 명세**　[인식·번역](../../api/stt-translation.md) · [입장·합성·취소](../../api/tts-room-functions.md) · [음색](../../api/tts-voice.md) · [복제 권한과 참조](../../api/voice-sample.md) · [워커와 서버 A](../../api/ai-interface.md) · [청자별 트랙](../../api/livekit-audio.md)

[담당자별 목록으로 돌아가기](README.md#start)
