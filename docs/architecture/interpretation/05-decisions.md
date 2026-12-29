# 05 · 긴급·취소와 음색 판단

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

> **참고 · 판단 방법**　함께 맞출 결과는 [긴급·취소](01-roles.md#directive)와 [음색·권한](01-roles.md#voice)에 있다. 아래의 구문 비교 방식과 내부 함수 구성은 담당자가 선택한다.

[영민 · 긴급과 취소](#directives)　[소희 · 음색 선택](#voice)　[상철 · 의성어](#sound)　[장문 처리 실험](09-open-questions.md#segments)

<a id="directives"></a>

## ⑥ 확정 원문을 받고 ⑦ 번역을 요청하기 전

**현재 코드**　`Interpreter._interpret`는 STT 결과의 `is_cancel`과 직전 발화를 읽는다. `_speak`는 STT의 두 bool을 그대로 복사한다. 현재 인식 어댑터의 값은 기본 `false`다. 이 경로만으로 긴급 처리가 작동한다고 가정하지 않는다.

**개발안**　영민의 판별 함수를 두 지점 사이에 한 번 넣는다. 지호는 `_end`에서 발화 순번과 같은 화자의 직전 후보를 기록한다. 이전 발화가 아직 인식 중이면 미확인 상태로 둔다. 응답 도착순으로 이전 발화를 덮어쓰지 않는다.

**규칙 주입**　영민의 `directives.rules_for(game: str | None, source_lang: str) -> RuleSet`은 서버 C에서 동기로 조회한다. 지호는 `_begin`에서 방의 `game`과 화자의 `speak_lang`으로 고르고 발화가 끝날 때까지 같은 객체를 넘긴다. 방 게임 변경은 다음 발화에 적용한다. 일치하는 설정이 없으면 빈 목록을 쓴다. 운영 목록을 예시로 채우지 않는다. 후속 의성어 목록은 상철이 발화 언어별로 제공한다.

```python
# 서버 C 내부 함수의 제안 시그니처
decide_directive(current: Turn, previous: Previous | None, *, rules: RuleSet) -> Directive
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
4. **대상 기록을 먼저 남긴다.** `is_cancel == (cancel_target_id is not None)`을 검증한다. 영민이 확정한 대상 ID를 지호가 워커에 기록한다. 이미 인계된 언어가 있으면 재생기에 한 번 전달한다. [인계 전후 규칙](06-runtime.md#handover)을 따른다. 이후 늦게 오는 번역·PCM도 버린다. `is_cancel=true`인 현재 발화는 정정문일 수 있다. 현재 ID까지 지우지 않는다.
5. **남은 문장을 보낸다.** `cancel_only`라면 현재 슬롯을 `skip`으로 닫는다. 정정문이면 새 ID로 번역과 합성을 계속한다. 이미 청자에게 들린 말은 되돌리지 않는다. 긴급 표시만으로 재생 중인 말을 끊지 않는다. 명시적인 취소는 아래 기준을 따른다.
6. **언어별로 보낸다.** `TranslationRequest`의 두 bool은 `Directive`에서 복사한다. GPU 2 모델이 이를 다시 정하지 않는다. 응답의 화자 ID·발화 ID·언어·두 bool이 다르면 해당 언어만 실패 처리한다.

<details>
<summary>기본 판별기 · 게임 목록 합의 전에도 같은 테스트 결과를 내는 규칙</summary>

1. 오류가 있으면 `skip`, 오류 없는 중간 결과는 `wait`, 확정한 빈 문장은 `skip`이다. 세 경우 모두 두 표시는 거짓이고 대상은 없다. 늦은 중간 결과는 호출 전에 버린다.
2. 테스트에서는 `RuleSet(**examples["rule_inputs"])`를 주입한다. 원문·목록·정정 쌍의 양쪽 모두 NFC 뒤 공백과 유니코드 문장부호 범주 `P*`만 제거한다. 빈 값은 일치하지 않는다. 부분 일치·유사도·감정 추정은 쓰지 않는다. 운영 목록이 없으면 빈 집합으로 시작한다.
3. `urgent`의 전체 문장과 일치하면 긴급이다. `cancel_only`에 있거나 `corrections`의 이전·현재 쌍에 일치하고 위의 대상 검사를 통과하면 그 ID만 취소한다. `pending`은 해당 지시에 아직 끝나지 않은 작업이 있는지 나타낸다. 직전 지시를 처음 기록할 때 `instructions` 목록으로 `is_instruction`을 정한다. 후보를 넘겨받은 뒤에는 저장된 판정을 그대로 쓴다.
4. 취소 전용 구문에 유효한 대상이 있을 때만 `cancel_only`다. 대상이 없으면 새 발화로 번역한다. 정정문은 이전 지시를 취소한 뒤에도 `translate`한다. 긴급과 취소는 동시에 참일 수 있다.
5. 후속 `route_text`는 기능을 켜고 행동이 `translate`이고 두 표시가 거짓일 때만 의성어를 검사한다. 목록이 비었거나 발화 언어가 지원되지 않으면 `translate`로 유지한다. 원음 허용 여부는 이 문자열 판정에서 결정하지 않는다.

</details>

**취소 범위**　[기존 `cancel`](../../../ai-worker/interpretation/playback.py#L541)은 [재생 중인 대상도 중단](../../../ai-worker/interpretation/playback.py#L188)한다. [C3](../../api/tts-room-functions.md#42-cancel)와 같은 동작이다. 대기 중인 청자에게만 취소를 적용하는 안은 [B2](../../guide/speech.md#b2) 합의 전까지 별도 예시로 둔다. 이 안에서는 이미 재생 중인 청자의 공유 스트림을 유지해야 하므로 기존 `cancel`을 그대로 호출하면 안 된다.

<a id="sound"></a>

## 의성어만 말했을 때 · 후속

영민이 긴급·취소를 처리한 뒤 상철이 일반 발화 전체를 언어별 의성어 목록과 비교한다. `sound_enabled=False`로 시작한다. 켜면 “탕탕!” 단독에 한해 지호가 보관한 원음 구간을 영민이 청자별로 최대 한 번 재생한다. `OriginalAudio.allowed`, `already_heard`, `play_before`, 취소 상태를 모두 확인한다. 이미 원음을 들었거나 허용되지 않으면 생략한다. “탕탕 소리가 난 곳으로 가”는 문장 전체를 번역한다. 무음·STT 오류·게임 효과음·불확실한 인식은 이 분기의 근거로 쓰지 않는다.

<a id="voice"></a>

## ⑨ 합성 직전의 음색 선택

**현재 코드**　[음색 선택 함수](../../../ai-worker/interpretation/stages/voice.py)와 [재생기](../../../ai-worker/interpretation/playback.py#L656)에 선택 로직이 나뉘어 있다.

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
| `active / access_denied` | `active`는 현재 연결에서 재실·AI 통역 동의가 확인된 상태다. `access_denied`는 A의 403 차단이다. 차단이 우선하며 [나중에 시작한 재확인](07-error-handling.md#access)으로만 해제한다. |
| `clone_consent / voice_clone_on` | 등록 사용 동의 확인과 방의 복제 사용 설정. `clone_consent`는 유효한 설정과 해당 샘플 사용 승인으로 계산한다. 확인 불가 시 거짓이다. Redis에 새 필드가 있다고 가정하지 않는다. `transcript_consent`로 대체하지 않는다. |
| `voice_sample_id / ready_ids` | 발화 시작의 샘플 ID와 A에서 확인된 사용 가능 ID 모음. 목록이 없거나 비면 복제할 수 없다. |
| `redis_synced / default_voice_id` | 최신 동기화 여부와 방에서 배정한 기본음. 번호 1~4는 `default_01`~`default_04`, 이후 순환한다. 기존 배정을 우선한다. |

| 조건을 위에서부터 검사 | `mode` | 소희가 반환할 값 | 영민의 행동 |
|---|---|---|---|
| `not active` 또는 `access_denied` 또는 유효한 기본음 없음 | `stop` | 두 ID 모두 `null` | 송출 중단, 슬롯 정리 |
| 복제 동의·설정·동기화 모두 참이고 샘플 ID가 준비 목록에 있음 | `clone` | `voice_sample_id`, `default_voice_id`, `allow_default_retry=true` | 등록 음색으로 한 번 호출 |
| 나머지 유효한 참가자 | `default` | 샘플 `null`, `default_voice_id`, 재시도 불허 | 기본음으로 바로 한 번 호출 |

**계획 적용 순서**　`stop`은 `allow_default_retry=false`, `default`는 샘플이 `null`이고 재시도도 거짓이다. 복제 준비와 기본음 배정은 분리한다. `ready_ids` 누락과 `null`을 구별하고, 누락은 입력 오류, 명시적 `null`은 기본음 후보로 처리한다. 최초 참가·AI 동의가 없으면 중단한다. 복제 자격만 확인되지 않으면 [기본음 조건](07-error-handling.md#access)을 따른다. 첫 PCM의 기준은 콜백에 한 바이트라도 전달했는지다. 버퍼가 재생 가능해졌는지는 별개다.

**같은 발화의 언어별 일관성**　발화 단위로 첫 음색 결정을 보관한다. 병렬 요청은 [한 번의 준비 조회와 계획](06-runtime.md#handover)을 공유한다. 다른 언어의 번역이 늦게 와도 새로 등록된 목소리로 중간 변경하지 않는다. 각 합성 직전과 재생 직전에 최신 철회 여부를 다시 검사한다. 복제 동의만 철회되면 기존 복제 요청과 캐시를 끊는다. 이때 새로 승인된 샘플로 갈아타지 않는다. 통역 자체가 허용되고 아직 합성음 조각을 보내지 않은 경우에만 기본음을 검토한다. `403`으로 접근을 거절당한 이전 발화는 재송출하지 않는다.

복제가 실패하면 [대체 허용과 재호출 조건](07-error-handling.md#fallback)을 적용한다. 음높이·세기·말속도는 [운율 실험](09-open-questions.md#prosody)에서만 다룬다.

---

← [04 공통 데이터와 API](04-data-contracts.md)　·　[목차](README.md)　·　[06 동시 처리와 재생 순서](06-runtime.md) →
