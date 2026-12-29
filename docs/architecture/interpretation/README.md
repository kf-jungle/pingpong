# PingPong 실시간 통역 개발 경계와 API 명세

2026-12-29 · 개발 초안 v0.2 · 실시간 통역 Agent 한정

[아키텍처 한 장](architecture.png)　[확대 가능한 SVG](architecture.svg)　[요청·응답과 기대 결과](examples.json)

> **⑥ 다음에 영민이 판단하고, ⑨ 직전에 소희가 선택한다.**
> 상철이 확정한 원문을 받아 영민이 긴급 여부와 취소 대상을 정한다. 지호가 이 결과로 번역을 요청한다. 소희가 고른 음색으로 영민이 합성을 요청하고, 청자마다 재생 순서를 관리한다.

**문서 읽는 법**　**Jira 반영**은 업무 경계를 이슈 본문에 기록한 사항이다. **현재 코드**는 [기준 커밋 0e8fd1af](https://github.com/kf-jungle/pingpong/tree/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/ai-worker/interpretation)에서 확인한 동작이다. **개발안**은 이번에 제시하는 함수·정책 기본값이다. **후속**은 비활성으로 시작한다. 이 문서와 그림만으로 배포 상태를 판단하지 않는다.

**함께 볼 문서**　[인식과 판별 V02·V03](../../agreements/README.md#v02) · [음색 결정 V09](../../agreements/README.md#v09) · [취소 적용 V12](../../agreements/README.md#v12). 서비스의 입출력은 [API 명세](../../api/README.md)와 [공통 예시](../../../contracts/README.md)를 따른다.

### 바로 찾기

[1. 역할과 전체 흐름](#roles) · [2. 공통 ID](#identity) · [3. 함수별 담당](#functions) · [4. 긴급·취소](#directives) · [5. 음색 선택](#voice) · [6. 서버 간 API](#network) · [7. 순서·장애](#queues) · [8. 구현 순서와 테스트](#testing)

<a id="roles"></a>

## 1. 담당자는 무엇을 받아 어디까지 결정하는가

| 담당 | 직접 결정하고 구현하는 일 | 다음 담당자에게 넘기는 것 | 맡지 않는 결정 |
|---|---|---|---|
| **지호** · PP-20 | LiveKit, 방별 워커, 화자별 버퍼, 발화 종료, 요청 분배, 연결 복구, GPU 운영 | 원음·화자·발화 ID·순번, 이전 발화 상태, 유효한 청자 목록과 남은 시간 | 긴급 분류 기준, 음색 선택, 재생 정책 |
| **상철** · PP-18 | GPU 1 인식, GPU 2 번역, 용어 선택, 금지·대상·방향 보존, 오역 교정 | ⑥ 확정 원문, ⑧ 언어별 번역문과 입력 그대로의 두 표시 | 이전 지시 삭제, 긴급 판정, 청자 큐 |
| **소희** · PP-22 · PP-17 | 샘플 등록·삭제, 동의와 준비 상태로 발화별 음색 결정, 기본음 대체 허용, GPU 3 TTS 엔진·품질 | 사용할 샘플 ID 또는 기본음 ID, 실패 시 대체할 ID 또는 중단, 합성 PCM | 어떤 발화를 먼저 호출할지, 재시도 실행, 청자별 재생 |
| **영민** · PP-43 · PP-19 · PP-93 | 긴급·취소 판별과 대상 지정, 우선순위, 번역 재사용·비용 집계, 합성 요청·재호출, 재생·취소 | ⑦ 전 판정, ⑨ 요청, ⑪ 청자별 큐와 취소 신호 | 모델 재학습, 등록·기본 음색을 다시 고르는 로직 |

**Jira 반영**　PP-18에서 PP-43으로 판별 책임을 옮겼다. PP-19에서 PP-22로 음색 선택과 대체 결정을 옮겼다. 기존 이슈의 담당자와 상태는 유지했다. PP-150의 스트리밍 연동은 상철의 기존 리뷰 건이다. 소희는 모델이 내보내는 형식, 영민은 조각을 받는 쪽을 검증한다. 두 번째 스트리밍 클라이언트를 만들지 않는다.

### 한 발화로 따라가기

| 그림 | 실행 위치와 담당 | 입력과 결과 |
|---|---|---|
| ①~③ | 앱 → A → 앱 → B → C · 영민·지호 | A가 권한을 확인해 토큰을 발급한다. 앱이 B에 접속하면 첫 참여자 기준으로 워커를 배정한다. |
| ④ | B → C · 지호 | P1의 `u17`과 P5의 `u16`을 별도 버퍼에 보관한다. P1의 뒷말이 늦어져도 P5를 기다리게 하지 않는다. |
| ⑤⑥ | C ↔ GPU 1 · 지호·상철 | “확킬하지…”는 보류한다. “마!”까지 한 발화로 확정한 원문이 C에 돌아온다. 중간 인식은 후속이다. |
| **⑥과 ⑦ 사이** | **C · 영민** | 이 예시에서 게임 지시 “확킬하지 마!”는 긴급이다. 취소 대상은 없다. P5의 `u16`은 그대로 둔다. |
| ⑦⑧ | C ↔ GPU 2 · 지호·상철 | 영민의 순위에 따라 지호가 영어 1건, 일본어 1건을 요청한다. 영어가 먼저 오면 즉시 다음 단계로 보낸다. |
| **⑨ 직전** | **C · 소희** | P1의 동의·설정·샘플 준비를 확인해 `vs_123`, 대체용 `default_01`을 반환한다. |
| ⑨⑩ | C ↔ GPU 3 · 영민·소희 | 영민이 언어별 번역문과 음색 결정을 요청에 반영한다. GPU 3에서 합성한 PCM이 C로 돌아온다. |
| ⑪⑫ | C → B → 앱 · 영민·지호 | P2·P3는 영어 합성 한 건을 공유한다. P2만 통역을 꺼도 P3와 일본어 P4는 계속 듣는다. |

**구현 원칙**　서버 C는 한 방의 상태와 호출을 관리한다. 세 GPU는 각각 요청을 받아 C에 결과를 돌려준다. GPU끼리 다음 단계로 직접 넘기지 않는다. C 안에서는 파이썬 함수와 데이터 객체를 사용한다. 새 HTTP 서버나 담당자별 서비스는 만들지 않는다. GPU 3대는 그림의 배치안이며 실제 가동 대수와 무관하다.

<details>
<summary>서버별 역할과 ①~⑫ 흐름을 그림으로 보기</summary>

[![PingPong 실시간 통역 역할 분담과 서버별 처리 흐름](architecture.png)](architecture.png)

</details>

<a id="identity"></a>

## 2. 서버 C 안에서 공유할 값

**현재 코드**　언어 코드는 `ko | en | ja | zh`, 시간은 정수 ms, 외부 시각은 UTC ISO 8601을 쓴다. 타임아웃 계산은 단조 시계를 쓴다. 예시의 `u17`은 식별자를 읽기 쉽게 줄인 값이다. 순번은 ID 문자열에서 읽지 않는다.

| 값 | 생성·유지 | 범위와 규칙 |
|---|---|---|
| `room_id / participant_id` | A → C | 방과 참여자 식별자. 닉네임은 키로 쓰지 않는다. |
| `utterance_id` | 지호 `_begin` | `u_` + UUID hex. 중간·최종 인식, 번역, 합성, 취소가 같은 ID를 쓴다. |
| `sequence` | 지호 `_end` | 방의 말끝 판정 순으로 1부터 증가한다. STT 응답이 뒤바뀌어도 유지한다. |
| `worker_epoch / speaker_sid / listener_sid` | 지호 · 개발안 | 워커 실행 세대와 각 연결 식별자. 기존 연결 객체와 대응시킨다. 이전 세션의 결과를 새 세션에 넣지 않는다. |
| `version / glossary_version` | A 발행, 지호 고정 | 발화 시작 때 언어·게임·용어집 버전을 고정한다. 퇴장·권한 상실·동의 철회는 즉시 재검사한다. |
| `is_urgent / is_cancel / cancel_target_id` | 영민 · 개발안 | 두 bool은 독립이다. 취소 대상은 같은 화자의 이전 ID 또는 `null`이다. 대상 ID는 C 내부에 둔다. |
| `segment_seq / chunk_index` | 개발안 · 지호·영민 | 발화 안의 구간, 합성 한 건 안의 조각을 각각 0부터 센다. 단일 구간은 0이다. PCM 본문에 JSON을 섞지 않는다. |
| `deadline / remaining_ms` | 지호 → 영민 | `ended_at + limit_seconds`에서 남은 시간을 계산한다. 재호출해도 기한을 새로 만들지 않는다. |

**개발안**　방마다 워커 하나, 화자마다 별도 버퍼 하나, 확정 발화마다 판정 하나, 언어마다 번역·합성 작업 하나, 청자마다 재생 상태 하나를 둔다. 상태 변경은 같은 방의 이벤트 루프에서 수행한다. 같은 발화의 판정과 취소 대상 기록 사이에 외부 호출을 끼우지 않는다.

<a id="functions"></a>

## 3. 어떤 함수에서 누가 무엇을 바꾸는가

아래 파일 경로는 `ai-worker/interpretation/` 기준이다. 별표는 개발안에서 추가하는 함수다. 기존 시그니처는 호출 관계를 보여주기 위해 선택 인수 일부를 생략했다.

| 호출자 → 구현자 | 함수 | 호출 시점과 반환값 |
|---|---|---|
| 지호 → 지호 | `room_state.py · watch_room_state`, `worker.py · Interpreter._begin / _end` | 설정 구독, 발화 스냅샷, 원음, 순번, 말끝 시각 생성 |
| 지호 → 상철 | `stages/stt.py · await transcribe(request, audio, *, config, session)` | PCM과 `SttRequest`를 받아 `SttResult` 반환 |
| 지호 → 영민 | ★ `directives.py · decide_directive(current, previous)` | 성공한 최종 원문 한 건에 한 번 호출해 `Directive` 반환 |
| 지호 → 상철 | ★ `route_text(turn, decision, *, sound_enabled=False)` | 일반 발화의 의성어 처리 분기만 보조한다. 기본은 번역이다. |
| 지호 → 지호 | ★ `group_listeners(speaker_id, source_lang, people)` | 유효한 청자를 `dict[lang, list[participant_id]]`로 묶는다. |
| 지호 → 영민 | ★ `priority_key(is_urgent, sequence, segment_seq=0)` | 번역·합성·재생 대기열의 정렬 키를 반환한다. |
| 지호 → 상철 | `stages/translation.py · await translate(request, *, config, session)` | 해당 언어의 `TranslationResult` 반환. 언어끼리 독립적이다. |
| 지호 → 영민 | `playback.py · await RoomPlayback.submit(translation, snapshot, *, sequence, original)` 또는 `skip(sequence, target_lang, *, snapshot, original)` | 발화·언어 슬롯마다 하나만 호출한다. `submit` 내부가 아래 음색 선택과 합성을 진행한다. |
| 영민 → 소희 | `stages/voice.py · select_speaker_voices(...)` + ★ `decide_voice(state)` | 기존 선택을 한 곳으로 모아 `VoicePlan`을 반환한다. |
| 영민 → 소희 | ★ `decide_fallback(plan, *, active, access_denied, cancelled, emitted_bytes, retries, remaining_ms, listener_count)` | 복제 실패 시 허용되는 기본음 ID 한 개 또는 `None` 반환 |
| 영민 → 합성 어댑터 | `stages/tts.py · build_tts_request(...)`, `VoiceClones.synthesize(request, play, *, default, timeout_ms)` | 요청을 한 번 만들고 `play(bytes)`로 PCM을 수신한다. 종료 시 `TtsResult` 반환 |
| 영민 → 재생기 | `RoomPlayback.cancel(utterance_id)`, `use_default_voice(request)` | 이전 작업만 취소한다. 기본음 전환 때 현재 작업의 음색 상태를 한 번 갱신한다. |

**공동 파일 편집 규칙**　지호가 `worker.py`에 호출을 연결한다. 상철은 `stages/stt.py`, `stages/glossary.py`, `stages/translation.py`를 맡는다. 소희는 `stages/voice.py`와 GPU 3 모델 입력 규칙을 맡는다. 영민은 `directives.py` 및 `playback.py`와 `voice_playback.py`의 호출·취소를 맡는다. `stages/voice_clone.py`의 권한·샘플 참조는 소희, 실패 후 단일 대체 콜백 연결은 영민이 맡는다. PP-150과 겹치는 전송 함수는 상철의 리뷰 결과를 먼저 반영한다.


<a id="directives"></a>

## 4. ⑥ 이후의 판단과 취소 계약

**현재 코드**　`Interpreter._interpret`는 STT 결과의 `is_cancel`과 직전 발화를 읽는다. `_speak`는 STT의 두 bool을 그대로 복사한다. 현재 인식 어댑터의 값은 기본 `false`다. 이 경로만으로 긴급 처리가 작동한다고 가정하지 않는다.

**개발안**　영민의 판별 함수를 두 지점 사이에 한 번 넣는다. 지호는 `_end`에서 발화 순번과 같은 화자의 직전 후보를 기록한다. 이전 발화가 아직 인식 중이면 미확인 상태로 둔다. 응답 도착순으로 이전 발화를 덮어쓰지 않는다.

```python
# 서버 C 내부 함수의 제안 시그니처
decide_directive(current: Turn, previous: Previous | None) -> Directive
# Turn = room_id, worker_epoch, participant_id, speaker_sid, utterance_id,
#        sequence, text, is_final, error_code
# Previous = turn, pending, is_instruction
# Directive = action, is_urgent, is_cancel, cancel_target_id
```

| 확정 원문 또는 상태 | 조건 | 행동 | 긴급 | 취소 대상 |
|---|---|---|---|---|
| “확킬하지…” | 중간 결과 | `wait` | 아니요 | 없음 |
| “확킬하지 마!” | 예시 게임의 긴급 지시 목록에 전체 구문 일치 | `translate` | 예 | 없음 |
| “내 자리 바꾸지 마.” | 금지 표현만 있음 | `translate` | 아니요 | 없음 |
| “방금 지시 취소” | 같은 화자의 직전 지시 `u15` 대기 중 | `cancel_only` | 아니요 | `u15` |
| “아니, 들어가지 마!” | `u15`가 “들어가!”로 확인됨 | `translate` | 아니요 | `u15` |
| “아니, 지금 빠져!” | 같은 지시를 바꾸고 긴급 구문에 일치 | `translate` | 예 | `u15` |
| “아니, 들어가지 마!” | 다른 화자만 말했거나 대상 불명확 | `translate` | 아니요 | 없음 |
| 빈 원문 또는 STT 오류 | 취소 근거 없음 | `skip` | 아니요 | 없음 |

1. **발화 상태를 먼저 본다.** 중간 결과를 받더라도 취소·송출을 확정하지 않는다. 발화가 끝나면 동일한 ID의 뒤늦은 중간 결과를 버린다. `wait`는 아직 끝나지 않은 발화라서 슬롯을 소모하지 않는다.
2. **긴급과 취소를 따로 계산한다.** 초기 개발은 정규화한 전체 구문과 명시적인 정정 쌍을 사용한다. “마”, 느낌표, 높은 음량 하나로 결정하지 않는다. 긴급 목록 밖이면 일반 순위로 번역한다. 예시에서는 유니코드 NFC 정규화 후 공백과 문장부호를 제거해 전체 구문을 비교한다. 이 처리로 번역 원문을 바꾸지 않는다. 한국어 예문은 개발용이다. 다른 언어·게임의 정확도는 별개로 검증한다.
3. **취소는 대상을 특정한 경우에만 실행한다.** 같은 방·워커 세대·화자·화자 연결의 직전 지시여야 한다. 순번은 현재보다 작고 ID는 달라야 하며 대기 중인 내용이 있어야 한다. 후보가 없거나 모호하면 원문 의미를 번역하고 다른 큐를 건드리지 않는다.
4. **대상 기록을 먼저 남긴다.** `is_cancel == (cancel_target_id is not None)`을 검증한다. 영민이 확정한 대상 ID를 지호가 워커에 기록하고 재생기에 한 번 전달한다. 이후 늦게 오는 번역·PCM도 버린다. `is_cancel=true`인 현재 발화는 정정문일 수 있다. 현재 ID까지 지우지 않는다.
5. **남은 문장을 보낸다.** `cancel_only`라면 현재 슬롯을 `skip`으로 닫는다. 정정문이면 새 ID로 번역과 합성을 계속한다. 이미 청자에게 들린 말은 되돌리지 않는다. 긴급 표시만으로 재생 중인 말을 끊지 않는다. 명시적인 취소는 아래 기준을 따른다.
6. **언어별로 보낸다.** `TranslationRequest`의 두 bool은 `Directive`에서 복사한다. GPU 2 모델이 이를 다시 정하지 않는다. 응답의 화자 ID·발화 ID·언어·두 bool이 다르면 해당 언어만 실패 처리한다.

**취소 범위**　[기존 `cancel`](../../../ai-worker/interpretation/playback.py#L541)은 [재생 중인 대상도 중단](../../../ai-worker/interpretation/playback.py#L188)한다. [C3](../../api/tts-room-functions.md#42-cancel)와 같은 동작이다. 대기 중인 청자에게만 취소를 적용하는 안은 [B2](../../guide/speech.md#b2) 합의 전까지 별도 예시로 둔다. 이 안에서는 이미 재생 중인 청자의 공유 스트림을 유지해야 하므로 기존 `cancel`을 그대로 호출하면 안 된다.

### 일반 발화의 의성어 처리 · 후속

영민이 긴급·취소를 처리한 뒤 상철이 일반 발화 전체를 언어별 의성어 목록과 비교한다. `sound_enabled=False`로 시작한다. 켜면 “탕탕!” 단독에 한해 지호가 보관한 원음 구간을 영민이 청자별로 최대 한 번 재생한다. `OriginalAudio.allowed`, `already_heard`, `play_before`, 취소 상태를 모두 확인한다. 이미 원음을 들었거나 허용되지 않으면 생략한다. “탕탕 소리가 난 곳으로 가”는 문장 전체를 번역한다. 무음·STT 오류·게임 효과음·불확실한 인식은 이 분기의 근거로 쓰지 않는다.

### 긴 문장의 중간 처리 · 후속

기준 코드는 최종 인식만 요청한다. 개발안은 **연속 두 번의 인식에서 일치한 앞부분**을 지호가 확보한 뒤 한국어 어미를 확인한다. 상철은 대상·행동·금지가 정해진 구간만 번역 후보로 확정한다. 영민이 확정 구간별로 긴급·취소를 먼저 판단하고, 지호가 아직 번역하지 않은 구간만 요청한다.

| 들린 부분 | 처리 | 청자가 듣는 내용 |
|---|---|---|
| “탕탕 소리가 난 곳으로…” | 장소만 확보해 보류 | 없음 |
| “…소희가 가고…” | 연결 어미만으로 명령을 확정하지 않음 | 없음 |
| “…영민은 가지…” | 대상 전환과 앞 지시가 명확할 때만 구간 0 확정 | Sohee, go where the shots came from. |
| “…마.” | 구간 1의 금지 확정 | Youngmin, don’t go. |

의미가 모호하면 전체 발화까지 기다린다. 이미 재생한 구간은 `(utterance_id, target_lang, segment_seq)`로 기억한다. 구간별 취소와 현재 `(sequence, target_lang)` 재생기 키의 확장이 합의되기 전에는 이 기능을 켜지 않는다.

<a id="voice"></a>

## 5. ⑨ 직전의 음색 선택과 대체 계약

**현재 코드**　`stages/voice.py`에 기본음 배정과 `select_speaker_voices`가 있다. `RoomPlayback.submit`과 `_select_voice`도 음색 후보·준비 상태를 확인한다. `VoiceClones.synthesize` 안에는 복제 실패 후 기본음 콜백으로 넘어가는 경로가 있다. 그 바깥에 다시 재시도 루프를 두면 같은 문장이 반복될 수 있다.

**개발안**　소희의 함수가 입력 상태를 해석한다. 영민은 결과를 적용하고 합성 생명주기를 관리한다. 지호는 필요한 연결·동의 상태만 전달한다.

```python
# 서버 C 내부 함수의 제안 시그니처
decide_voice(state: VoiceState) -> VoicePlan
decide_fallback(plan: VoicePlan, *, active: bool, access_denied: bool,
                cancelled: bool, emitted_bytes: int, retries: int,
                remaining_ms: int, listener_count: int) -> str | None
```

| 입력 | 제공자가 지켜야 할 의미 |
|---|---|
| `active / access_denied` | 현재 화자 연결·통역 권한과 A의 명시적 거절 상태. 거절된 세대의 음성은 재활용하지 않는다. |
| `clone_consent / voice_clone_on` | 등록 사용 동의 확인과 방의 복제 사용 설정. `clone_consent`는 승인 정보를 정리한 내부 값이다. Redis에 새 필드가 있다고 가정하지 않는다. `transcript_consent`로 대체하지 않는다. |
| `voice_sample_id / ready_ids` | 발화 시작의 샘플 ID와 A에서 확인된 사용 가능 ID 모음. 목록이 없거나 비면 복제할 수 없다. |
| `redis_synced / default_voice_id` | 최신 동기화 여부와 방에서 배정한 기본음. 번호 1~4는 `default_01`~`default_04`, 이후 순환한다. 기존 배정을 우선한다. |

| 조건을 위에서부터 검사 | `mode` | 소희가 반환할 값 | 영민의 행동 |
|---|---|---|---|
| 화자 이탈, 접근 거절, 유효한 기본음도 없음 | `stop` | 두 ID 모두 `null` | 송출 중단, 슬롯 정리 |
| 동의·설정·동기화·정확한 샘플 준비 모두 충족 | `clone` | `voice_sample_id`, `default_voice_id`, `allow_default_retry=true` | 등록 음색으로 한 번 호출 |
| 나머지 유효한 참가자 | `default` | 샘플 `null`, `default_voice_id`, 재시도 불허 | 기본음으로 바로 한 번 호출 |

**같은 발화의 언어별 일관성**　발화 단위로 첫 음색 결정을 보관한다. 병렬 요청은 진행 중인 준비 조회를 공유한다. 다른 언어의 번역이 늦게 와도 새로 등록된 목소리로 중간 변경하지 않는다. 각 합성 직전과 재생 직전에 최신 철회 여부를 다시 검사한다. 복제 동의만 철회되면 기존 복제 요청과 캐시를 끊는다. 통역 자체가 허용되고 아직 합성음 조각을 보내지 않은 경우에만 기본음을 검토한다. `403`으로 접근을 거절당한 이전 발화는 재송출하지 않는다.

**대체는 한 군데에서만 실행한다.** 운영 연결에서는 `select_speaker_voices`가 ID 배정을 담당하고 `decide_voice`가 그 결과에 허용 조건을 붙인다. 복제 실패 시 기존 `VoiceClones.synthesize → default` 경로에서 `decide_fallback`을 한 번 호출한다. 아직 활성 상태이고 차단·취소가 없으며 유효 청자가 남고, `emitted_bytes == 0`, `retries == 0`, `remaining_ms > 0`일 때만 ID가 나온다. 영민이 해당 작업에 재시도 횟수를 먼저 기록하고 `player.use_default_voice`를 거쳐 기본음을 한 번 요청한다. 합성 조각을 이미 콜백으로 보냈으면 남은 조각만 버린다. 발화 전체를 다시 읽지 않는다.

**운율은 서버 C 내부의 후속 실험이다.** 지호가 동의된 원음 버퍼를 읽기 전용으로 연결한다. 소희의 `analyze_prosody(pcm16, sample_rate_hz, voiced_ms, syllable_count)`는 유성 구간의 YIN 기반 F0, 상대 RMS, 초당 음절 수를 반환한다. 값이 부족하면 `None`으로 둔다. 실험이 늦어져도 번역·합성을 막지 않는다. 현재 앱에 표시하지 않으며 GPU 3의 요청에도 넣지 않는다.


<a id="network"></a>

## 6. 통신 명세

### 6.1 앱·서버 A·LiveKit·Redis

| 경로 | 계약 | 상태 |
|---|---|---|
| 방 입장 응답 | `room_id, participant_id, room_token, livekit_token`. 앱은 LiveKit 접속에 `livekit_token`만 쓴다. | [저장소 예시](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/contracts/room.entry.response.json) |
| `POST /api/v1/rooms/{room_id}/livekit-token` | 참가자 인증, 본문 없음. 200에 새 `livekit_token`, 401 토큰 무효, 404 방 없음, 422 동의 필요 | [재발급 경로](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/call/RoomCallController.java) |
| `PATCH /api/v1/rooms/{room_id}/participants/me/settings` | 변경할 설정만 보낸다는 설계다. 응답을 실제 상태 갱신으로 간주하려면 구현 확인이 필요하다. | 위 기준 커밋에서 **501 미구현** |
| A → Redis → C | A만 기록한다. C는 `room:{room_id}`를 구독한 뒤 `room:{room_id}:state`를 읽고 `room:{room_id}:glossary:v{N}`를 읽는다. | `N = glossary_version` |
| B → C | 동의한 화자의 원본 마이크만 구독한다. 공유 오디오·합성 트랙은 배제한다. 비공개 명령은 공개 원음에 섞이기 전에 분리해야 한다. | `worker.py`에 비공개 명령 분리 관련 PP-36 확인 필요 |
| C → B → 앱 | `interpretation:{listener_id}`를 청자별 권한으로 발행한다. 같은 합성 데이터를 공유해도 읽는 위치와 취소는 독립적이다. | `listener_tracks.py` 기준 |

**방 상태**　`room_id, version, game, map, glossary_version, participants[]`가 스냅샷에 있다. 각 참여자는 `participant_id, number, nickname, speak_lang, listen_lang, interpretation_on, voice_clone_on, voice_sample_id, default_voice_id, transcript_consent`를 가진다. 워커는 사용 필드만 추출한다. 재연결·버전 누락 시 최신 상태를 다시 읽는다. 용어집 조회 실패 시 유효한 이전 용어만 유지한다. 동기화가 불확실하면 복제는 중지한다. 워커 재시작 시 밀린 음성을 폐기한다.

### 6.2 서버 C → 서버 A

세 POST의 [요청·응답 예시](examples.json)는 `worker_api`에 있다. `/api/v1` 접두어 없이 JSON 본문과 `Authorization: Bearer <worker_token>`을 쓴다. 모델 호출 세션과 인증 헤더를 분리한다.

| 요청 | 필수 본문 | 성공 | 실패 시 동작 |
|---|---|---|---|
| `/internal/voice-clones/check` | `room_id, participant_id, voice_sample_id`. 샘플이 `null`이면 현재 참가 유효성만 확인한다. | 204, 본문 없음 | 403은 차단, 409는 복제만 불허. 준비 상태 시간 초과는 미확인으로 취급한다. |
| `/internal/voice-clones/reference` | 위와 같은 필드. 사용 승인된 샘플 ID를 보낸다. | 200, `voice` 또는 `ref_audio` 한 개 | 거절 시 중단. 잘못된 주소·이중 응답은 복제 입력으로 사용하지 않는다. |
| `/internal/ai-events` | `events[]`. 항목은 `event_id, type, room_id, at, data` | 204, 본문 없음 | 응답 유실·일시 장애는 같은 ID로 재전송. 422·501이면 묶음을 나눠 거절된 항목만 격리한다. |

`check`와 `reference`는 각각 최대 150ms를 사용한다. 준비 조회 예산은 `min(150, timeout_ms // 4)`다. 진행 중 권한 확인 주기는 코드상 0.5초다. 철회 이벤트를 먼저 받으면 즉시 중단한다. `voice`는 `pp_` 뒤 소문자 16진수 32자리다. `ref_audio`는 서울 리전 S3의 HTTPS 주소로, 현재 샘플과 일치하는 `/voice-staging/{sample_id}` 경로와 쿼리를 확인한다. 사용자 정보·별도 포트·프래그먼트·리다이렉트는 허용하지 않는다. 서명 URL을 로그에 남기지 않는다.

| 지원 이벤트 | `data` | 측정 단위 |
|---|---|---|
| `interpretation.status` | `participant_ids[]`, `state = ok / failed / recovered`, `stage = stt / translation / tts / null` | 영향을 받는 사람에게 즉시 알린다. |
| `quality.recorded` | `utterance_id, source_lang, target_lang, speech_ended_at, endpoint_detected_at, stage_ms, total_ms, result, failed_stage` | 발화와 목표 언어당 한 건. 같은 언어에서는 첫 송출 기준이다. |

`stage_ms` 안에는 `stt, translation, tts`를 넣고 실행하지 않은 단계는 `null`로 둔다. `result`는 `interpreted / original / live / skipped`다. `interpreted`이면 `total_ms`는 0 이상의 필수 정수다. `failed_stage`는 실패 단계 또는 `null`이다. 원문·번역문·PCM·목소리 ID는 품질 이벤트에 넣지 않는다. 기준 서버에서 `voice_clone.status`가 섞이면 묶음 전체가 501이다. 워커 송신·복구 경로의 실서버 검증은 별도다.

근거는 [VoiceCloneController](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java)와 [AiEventController](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/call/AiEventController.java)다. 송신자는 빈 이벤트 묶음과 정의되지 않은 필드를 보내지 않는다.

### 6.3 서버 C 내부 데이터와 GPU 요청의 차이

**C 내부 공통값**　`U`는 `utterance_id, participant_id`다. `D`는 `is_urgent, is_cancel`이다. `R`은 `duration_ms, error_code`다. 아래 약자는 문서에서만 쓴다. 실제 필드명과 값은 [examples.json](examples.json)의 `flow`에 있다.

| 객체 | 필드 |
|---|---|
| `SttRequest` | U, `speak_lang, is_final, terms[]`. 오디오 바이트는 별도 인수다. |
| `SttResult` | U, `speak_lang, is_final, text, words[]`, D, R. 실제 어댑터에서 단어 시간이 없으면 빈 목록이다. |
| `TranslationRequest` | U, `source_lang, target_lang, text, game, terms[]`, D. 게임명은 없으면 `null`이다. |
| `TranslationResult` | U, `target_lang, text`, D, R. 새 긴급·취소 판단은 하지 않는다. |
| `TtsRequest` | U, `sequence, target_lang, text, voice_sample_id, default_voice_id`, D |
| `TtsResult` | U, `target_lang, sample_rate_hz`, D, R. 성공하면 24000, 실패하면 `null`이다. PCM은 콜백으로 따로 온다. |

**사용 예시**　`u17`에서 STT의 기본값은 둘 다 `false`다. 영민이 한 번 판단한 뒤 다음 두 객체가 C 안에서 만들어진다.

```json
{
  "directive": {
    "action": "translate",
    "is_urgent": true,
    "is_cancel": false,
    "cancel_target_id": null
  },
  "voice_plan": {
    "mode": "clone",
    "voice_sample_id": "vs_123",
    "default_voice_id": "default_01",
    "allow_default_retry": true
  }
}
```

**수신 검증**　ID는 비어 있지 않은 문자열, 순번은 1 이상, 소요 시간은 0 이상의 정수 ms다. 필수 키가 빠졌거나 두 표시가 불리언이 아니면 해당 작업을 거절한다. 취소 대상은 현재 ID와 달라야 하며, 같은 화자·같은 연결의 앞선 발화인지 다시 확인한다.

**GPU 1 · 음성 인식**　`POST {STT_URL}/audio/transcriptions`. 기본 설정은 `fake`다. `vllm` 선택 시 설정된 기본 URL을 사용하며 `/v1`을 중복해서 붙이지 않는다.

- `multipart/form-data`에 `model, language, temperature=0, response_format=json, file`을 넣는다. 16kHz 모노 PCM16을 WAV로 감싸 전송한다.
- `STT_SEND_TERMS=true`이고 모델이 힌트를 지원할 때만 `prompt`에 후보 단어를 넣는다. 기본은 꺼져 있다. 방 용어집의 “확킬”, “개피”는 여기에서 인식 후보로만 쓰인다.
- 응답 `{"text":"확킬하지 마!"}`에 C의 어댑터가 발화·화자 ID를 연결한다. 빈 인식과 실패는 구분한다. `STT_TIMEOUT / STT_FAILED`는 해당 발화만 종료한다. 허용된 원음 대체 여부는 별도로 판단한다.

**GPU 2 · 번역**　`POST {TRANSLATION_URL}/chat/completions`. `model, messages, max_tokens=128, temperature=0, stream=true, chat_template_kwargs.enable_thinking=false`를 전송한다.

- `Term`은 `term_id, layer, source_text, source_lang, translations`다. `terms_between`으로 방향과 방별 우선순위를 적용하고 `find_terms`로 원문 일치와 유사 후보를 구분한다. “확킬 → finish off”를 반영하고 원문에 없는 “개피”는 강제로 넣지 않는다.
- SSE의 `choices[0].delta.content`를 모은다. 종료 사유가 `stop`이고 문장이 비어 있지 않아야 한다. 목표 언어 오류는 같은 시간 예산 안에서 한 번만 재시도한다. `TRANSLATION_TIMEOUT / TRANSLATION_FAILED`는 해당 언어에만 적용한다.
- `is_urgent`와 `is_cancel`은 C가 대기 순서와 취소에 쓴다. 번역 어댑터가 요청값을 결과에 보존한다. “하지 마”의 금지 의미는 별도로 번역에서 유지한다.

**GPU 3 · 합성**　`VOICE_CLONE_URL`과 `VOICE_DEFAULT_URL`은 각각 완성된 POST 주소다. 실제 모델 요청 샘플은 `examples.json → provider_samples`에 있다.

| 항목 | 등록 음색 | 기본 음색 |
|---|---|---|
| `task_type` | `Base` | `CustomVoice` |
| 음색 입력 | A가 승인한 `voice` 또는 `ref_audio` 중 하나, `x_vector_only_mode=true` | `default_01~04`를 순서대로 `ryan, vivian, aiden, serena`에 매핑 |
| 형식 | `response_format=pcm, stream_format=audio` | PCM은 `stream=true, stream_format=audio`. 완성 WAV는 `stream=false` |
| 공통 | 최대 512자의 `input`, `language`에 `Korean / English / Japanese / Chinese` 사용 | `max_new_tokens=375`. 발화 ID·동의 정보·분석한 F0는 모델 입력에서 제외 |

PCM은 24kHz 모노 16비트 리틀엔디언이다. HTTP 응답은 200과 `audio/pcm` 또는 `application/octet-stream`을 확인한다. 20ms는 960바이트다. 네트워크 청크는 프레임 중간에서 끊길 수 있어 남은 바이트를 이어 붙인다. 기준 재생기는 `PLAYABLE_BYTES=48000`만큼 모으거나 짧은 문장이 끝나면 재생을 시작한다. 이는 **오디오 1초 분량**이며 매번 1초를 기다리는 타이머와 다르다. `TTS_TIMEOUT / TTS_FAILED`가 나면 5장의 대체 조건을 적용한다.


<a id="queues"></a>

## 7. 재생 순서, 재사용, 장애 처리

### 같은 시간에 두 사람이 말하면

1. **지호**가 발화 종료 순번을 부여하고 언어별 작업을 연다. 현재 코드는 VAD 무음 0.5초, 최대 20초 단위, 최종 인식 요청을 사용한다. `Silero VAD + Kiwi`를 조합한 중간 판단은 실험 항목이다.
2. **영민**이 번역 전과 합성·재생 대기의 우선순위를 긴급 0, 일반 1로 정한다. 정렬 키는 `(priority, sequence, segment_seq)` 세 값이다. 진행 중 GPU 연산이나 이미 들리는 소리를 긴급 판정만으로 끊지 않는다.
3. **지호**는 대기 중인 번역 요청을 이 순서로 꺼낸다. **영민**은 청자별로 재생 가능한 항목에서 같은 규칙을 적용한다. 먼저 준비된 긴급 `u17`이 대기 중인 일반 `u16`을 추월해도 `u16`은 남는다. P2의 통역 해제는 P2의 남은 슬롯만 닫는다.
4. **개발안**　기존 순번 기반 재생기 앞에 대기 항목을 예약한다. 긴급 항목이 앞설 때 기존 순번을 고쳐 쓰지 않는다. 먼저 끝난 순번을 기록해 일반 발화의 순서가 따라왔을 때 이미 처리한 슬롯을 건너뛴다. 같은 순위에서는 앞 순번이 완료·실패·만료될 때까지 순서를 지킨다. 무음·실패·취소·대상 없음도 각각 한 번씩 종료시킨다.
5. 같은 합성 결과를 공유하는 청자들의 재생 위치와 연결 세대는 따로 둔다. 한 명이 나가면 그 청자만 제거한다. 마지막 청자가 사라지면 남은 작업을 중지한다. 취소되었거나 이전 워커·이전 연결에서 온 조각은 무시한다.

**재사용 기본값**　PP-93의 첫 범위는 같은 발화의 동일 요청을 한 번만 처리하는 것이다. 번역 키는 `(room_id, worker_epoch, utterance_id, segment_seq, source_lang, target_lang, game, glossary_version, model_version)`에 해당 구간의 확정 문장이 같은지 확인한다. 합성은 여기에 최종 번역문·음색 버전·모델 설정·접근 권한 범위가 모두 같아야 공유한다. 메모리에만 두고 종료·철회 시 정리한다. 긴급 콜아웃의 다른 발화 간 캐시는 기본으로 끈다. 긴급하다는 이유만으로 번역·합성을 생략하지 않는다.

**비용 집계 기본값**　영민이 언어별 실제 요청·재시도·공유한 횟수를 분리한다. 영어 청자가 두 명이어도 영어 번역 1건, 같은 음색의 합성 1건, 청자별 전달 2건이다. 재시도는 실제 요청 수에 포함한다. 비용 계산에는 승인된 단가만 쓰고 단가가 없으면 호출량만 남긴다.

### 실패했을 때의 책임

| 상황 | 실행할 동작 | 담당 |
|---|---|---|
| STT 오류·시간 초과 | 해당 발화의 번역을 생략한다. 실제 무음과 오류를 구분한다. 이전 지시를 취소하지 않는다. | 상철이 실패를 반환하고 지호가 슬롯을 닫음 |
| 일본어만 번역 실패 | 일본어 합성만 생략한다. 영어 성공분은 즉시 합성한다. | 상철·지호 |
| 등록 음색이 준비되지 않음 | 통역 권한이 유효하면 처음부터 기본음을 사용한다. 복제 실패 횟수로 세지 않는다. | 소희 결정, 영민 호출 |
| 복제 도중 실패 | 첫 PCM 전달 전이고 5장의 조건에 맞을 때만 기본음 1회. 이후 실패는 나머지 조각을 폐기한다. | 소희 결정, 영민 실행 |
| 원음 대체 | 재생 전에는 허용·미청취·기한 내·미취소 조건에서 한 번. 재생 도중 장애는 [기존 원음 대체 규칙](../../tts-playback.md)을 따른다. `submit`이 처리했으면 워커가 다시 넣지 않는다. | 지호가 권한 제공, 영민이 1회 재생 |
| Redis 단절·워커 교체 | 마지막 유효 설정으로 원음 통화를 유지한다. 복제는 중단하며 재접속 후 최신 설정으로 새 발화부터 처리한다. | 지호 |
| GPU 장애·미배정 | 외부 전송 허용 범위에 한해 대체 경로를 검토한다. 기본은 외부 전송 비활성이다. | 지호가 연결, 각 모델 담당이 입력 검증 |
| 서버 A 장애 | 상태·품질 이벤트만 보관 후 같은 `event_id`로 재전송한다. 토큰·서명 URL·음성·원문은 재전송 대기열에 넣지 않는다. | 지호가 송신, 영민이 A 수신 경계 확인 |

**현재 설정과 목표를 구분한다.** `STT_TIMEOUT_MS=1000`, `TRANSLATION_TIMEOUT_MS=1500`, `INTERPRETATION_LIMIT_SECONDS=3`, `ORIGINAL_DELAY_LIMIT_SECONDS=10`은 코드 기본값이다. 각 단계와 재호출은 발화의 남은 예산을 넘기지 않는다. 최초 통역음 P50 700ms 이하·P95 1,000ms 이하는 그림의 목표다. 아직 달성 여부를 측정하지 않았다.

### 앱과 합의할 메시지 초안 · 현재 비활성

청자별 취소는 우선 서버 C에서 처리한다. 앱에 이미 들어간 조각까지 제거하려면 재생기에서 해당 구간을 식별할 수 있어야 한다. 아래 두 메시지는 신규 제안이며 현재 운영 API로 호출하지 않는다.

```json
{
  "to_listener": {
    "type": "playback.control",
    "room_id": "r_1",
    "track_sid": "track_en_p2",
    "utterance_id": "u15",
    "segment_seq": 0,
    "state": "cancelled"
  },
  "to_server_a": {
    "type": "playback.started",
    "event_id": "e_play_17_p2",
    "room_id": "r_1",
    "track_sid": "track_en_p2",
    "utterance_id": "u17",
    "segment_seq": 0,
    "played_at": "2026-12-29T04:30:05.000Z"
  }
}
```

- **C → 앱**은 LiveKit DataChannel로 해당 청자에게만 전달한다. 구간 시작은 `state=started`, 취소는 `cancelled`다. 현재 트랙과 연결 세대가 일치하는 경우에만 적용한다. 취소가 먼저 왔다면 늦은 시작 메시지를 무시한다.
- **앱 → A**는 인증된 WebSocket에서 재생 시작을 한 번 보고한다. A가 인증 세션으로 리스너를 확인한다. 같은 `event_id`는 한 번만 처리한다. 사용자 기기 시계와 서버 시계의 오차를 보정하기 전에는 두 시각을 그대로 빼서 지연을 단정하지 않는다.
- `quality.recorded.total_ms`는 C가 첫 소리를 송출하기까지의 시간이다. `PlaybackReport`의 기기 확인과 구분한다. 보고가 없으면 미확인이고 재생 실패로 세지 않는다. 원음·음높이·문장 본문을 이 메시지에 포함하지 않는다.

<a id="testing"></a>

## 8. 네 명이 독립적으로 시작하는 순서

**1차 작업은 병렬로 진행한다.** 각자 [공통 예시](examples.json)의 `flow`를 입력으로 쓴다. 테스트용 `u17`에서 상철의 STT 결과에 두 표시가 `false`인 상태에서 영민의 긴급 판별 결과 `true`로 바뀌는 경계를 확인할 수 있다.

| 담당 | 처음 만들거나 바꿀 것 | 연결 전 완료 기준 |
|---|---|---|
| 지호 | 화자별 직전 후보·연결 세대, `_interpret → _speak` 판정 전달, 언어별 작업 종료 | P1·P5 동시 발화가 섞이지 않고 영어 1회·일본어 1회. 늦은 STT와 누락 슬롯 재현 |
| 상철 | `transcribe / translate` 입출력 고정, 용어 추출과 금지 표현 검사 | 긴급·취소 네 조합을 번역 결과에도 유지. 잘못된 언어의 재시도는 해당 언어만 1회 |
| 소희 | 기존 음색 선택 경로 통합, 등록·기본·중단과 대체 결정, GPU 3 입력 검증 | 준비 목록 없음·불일치·거절·삭제·철회·첫 조각 전후를 구분. 원음 운율은 합성 요청에서 제외 |
| 영민 | `decide_directive`, 대상 ID 지정, 우선 대기열과 합성 단일 콜백, 청자별 취소 | 정정 대상 외의 큐를 보존. 첫 조각 이후 재시도 0회. P2 통역 해제 뒤 P3·P4 정상 재생 |

**2차 통합**　지호와 영민이 ⑥→⑦에서 잘못된 이전 발화를 지우지 않는지 확인한다. 상철과 영민은 ⑦→⑧→⑨의 두 표시를 왕복 검증한다. 소희와 영민은 ⑨→⑩에서 모델 호출 횟수와 대체 시점, 상철의 PP-150 연동을 함께 확인한다. 마지막으로 네 명이 2인 통화와 5인 동시 발화에서 실제 앱 재생까지 점검한다.

### 각자 구현한 결과를 같은 예시로 확인하기

[examples.json](examples.json)에서 아래 키를 찾아 입력과 출력을 대조한다. 각 예시는 독립적이다. `override`는 기준 객체에서 해당 키만 덮어쓴다. `null`과 빈 목록은 그대로 적용한다.

| 담당 | 입력 | 통과 기준 |
|---|---|---|
| 지호 | `flow.listeners`와 `flow.stt_request` | `expected_groups`와 같은 청자 구성. 영어·일본어 각 1건. 실패한 언어만 `skip` 처리 |
| 상철 | `flow.stt_result`와 `directive`, `provider_samples` | 번역 요청·응답의 발화 ID, 목표 언어, 금지 의미와 두 표시 유지 |
| 영민 | `directives` 20건의 `current / previous` | `expected`의 행동·표시·대상 ID 일치. `is_final` 생략 시 true, `error_code` 생략 시 null로 읽음 |
| 소희 | `flow.voice_state`에 `voice_cases` 9건 적용 | `expected`대로 등록음·기본음·중단 결정. 중단 시 음색 ID를 둘 다 비움 |
| 소희 → 영민 | `flow.voice_plan`과 `fallback.base`에 `fallback.cases` 8건 적용 | 기본음 ID가 나오면 해당 언어만 1회 재호출. null이면 호출하지 않음 |
| 지호·영민 | `queue_cases`, `worker_api` | 순서·취소·재접속·지연 응답과 내부 HTTP 성공 응답을 대조. 혼합 재생 중 취소 예시는 B2 비교안 |
| 상철·영민 | `sound_cases` | 의성어 분기 설정별 경로를 비교하고 원음 재생 권한은 별도 확인 |

**구현 기본값**　합성 시도 번호는 최초 0, 기본음 재시도 1이다. 영민은 유효한 시도와 청자 연결이 모두 일치할 때만 다음 조각을 수락한다. 중복·이전 시도의 응답은 폐기한다. 한 언어의 재시도는 다른 언어의 순번이나 기한을 바꾸지 않는다.

`repository_examples`는 [저장소 예시](../../../contracts/README.md)의 기준 커밋 사본이다. 테스트 입력으로 사용할 수 있으나 실제 인식 정확도, 재접속, 동시 처리, 음질과 지연은 기기·모델을 연결해 검증해야 한다.

### 팀 결정이 필요한 사항과 적용 전 기본값

| 확인할 사항 | 그 전까지 사용할 기본값 |
|---|---|
| 게임별 긴급 목록과 오판 허용 수준 | 확인한 전체 구문만 테스트한다. 불명확한 취소로 다른 발화를 지우지 않는다. |
| 이미 재생 중인 음성과 긴급 지시가 겹칠 때 | 남은 대기 순서만 조정한다. 강제 절단은 끈다. |
| 외부 전송·추가 음성 수집 동의 범위 | 기존 허용 범위를 넓히지 않는다. 통화 초반 자동 수집은 끈다. |
| 앱 메시지와 공용 데이터 형식 변경 | 기존 형식을 유지한다. 변경 합의 후 공용 예시와 생산자·소비자 테스트를 같은 PR에 반영한다. |

그림의 **＋**는 후속 분담 제안이다. PP-143 지호의 연결 점검 문서, PP-144 소희의 별도 동의 기반 샘플 수집, PP-153 영민의 게임 감지·용어집 적용은 이번 Jira 변경에 포함하지 않았다. 의성어·증분 통역·운율 분석·발화 간 콜아웃 재사용도 후속이다.

---

**근거와 적용 범위**　팀 AI 인터페이스 초안은 2026-12-29 20:46:25 KST, 기존 역할 분담은 2026-12-29 19:57:42 KST 동기화본이다. 두 역할 이동은 이 문서 1장의 PP-18·43·19·22를 따른다. 현행 동작은 기준 코드와 예시를 우선해 구분했다. 이 자료는 개발 참고용이다. 제품 코드와 공용 API는 그대로 유지한다.
