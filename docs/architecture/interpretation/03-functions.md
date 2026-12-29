# 03 · 함수와 파일별 담당

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

아래 파일 경로는 `ai-worker/interpretation/` 기준이다. 별표는 개발안에서 추가하는 함수다. 기존 시그니처는 호출 관계를 보여주기 위해 선택 인수 일부를 생략했다.

<a id="worker"></a>

## ④~⑧ 원음 수집부터 번역까지

| 호출자 → 구현자 | 함수 | 호출 시점과 반환값 |
|---|---|---|
| 지호 → 지호 | `room_state.py · watch_room_state`, `worker.py · Interpreter._begin / _end` | 설정 구독, 발화 스냅샷, 원음, 순번, 말끝 시각 생성 |
| 지호 → 상철 | `stages/stt.py · await transcribe(request, audio, *, config, session)` | PCM과 `SttRequest`를 받아 `SttResult` 반환 |
| 지호 → 영민 | ★ `directives.py · decide_directive(current, previous)` | 성공한 최종 원문 한 건에 한 번 호출해 `Directive` 반환 |
| 지호 → 상철 | ★ `route_text(turn, decision, *, sound_enabled=False)` | 일반 발화의 의성어 처리 분기만 보조한다. 기본은 번역이다. |
| 지호 → 지호 | ★ `group_listeners(speaker_id, source_lang, people)` | 유효한 청자를 `dict[lang, list[participant_id]]`로 묶는다. |
| 지호 → 영민 | ★ `priority_key(is_urgent, sequence, segment_seq=0)` | 번역·합성·재생 대기열의 정렬 키를 반환한다. |
| 지호 → 상철 | `stages/translation.py · await translate(request, *, config, session)` | 해당 언어의 `TranslationResult` 반환. 언어끼리 독립적이다. |

<a id="playback"></a>

## ⑨~⑫ 음색 선택부터 재생까지

| 호출자 → 구현자 | 함수 | 호출 시점과 반환값 |
|---|---|---|
| 지호 → 영민 | `playback.py · await RoomPlayback.submit(translation, snapshot, *, sequence, original)` 또는 `skip(sequence, target_lang, *, snapshot, original)` | 발화·언어 슬롯마다 하나만 호출한다. `submit` 내부가 아래 음색 선택과 합성을 진행한다. |
| 영민 → 소희 | `stages/voice.py · select_speaker_voices(...)` + ★ `decide_voice(state)` | 기존 선택을 한 곳으로 모아 `VoicePlan`을 반환한다. |
| 영민 → 소희 | ★ `decide_fallback(plan, *, active, access_denied, cancelled, emitted_bytes, retries, remaining_ms, listener_count)` | 복제 실패 시 허용되는 기본음 ID 한 개 또는 `None` 반환 |
| 영민 → 합성 어댑터 | `stages/tts.py · build_tts_request(...)`, `VoiceClones.synthesize(request, play, *, default, timeout_ms)` | 요청을 한 번 만들고 `play(bytes)`로 PCM을 수신한다. 종료 시 `TtsResult` 반환 |
| 영민 → 재생기 | `RoomPlayback.cancel(utterance_id)`, `use_default_voice(request)` | 이전 작업만 취소한다. 기본음 전환 때 현재 작업의 음색 상태를 한 번 갱신한다. |

<a id="calls"></a>

## 실행 방식과 호출 상한

**서버 C 개발안**　횟수는 정상 연결 한 세대 기준의 상한이다. 입력이 무효하거나 기한이 지나면 다음 단계는 0회다. ★ 함수는 입력을 바꾸거나 외부 I/O를 실행하지 않는다. 모형은 [공통 필드 사전](04-data-contracts.md#fields), 순서는 [상태 전이](02-data-flow.md#states)를 따른다.

| 함수 | 실행·횟수 | 반환과 실패 |
|---|---|---|
| `watch_room_state` | 비동기, 방당 활성 작업 1개 | 연결이 끊겨도 같은 작업 안에서 재구독한다. 종료 시 취소하고 기다린다. |
| `_begin / _end` | 동기, 음성 구간당 각 0~1회 | `_begin`이 `None`이면 종료 호출도 없다. `_end`에서 연결 확인 후 순번을 부여한다. |
| `_interpret / transcribe` | 비동기, 순번당 각각 1회 이하 | `SttResult`의 오류와 공백을 구분한다. 인식 실패는 자동 재시도하지 않는다. |
| ★ `decide_directive` | 동기, 최종 결과당 1회 이하 | `Directive` 반환. 최종 처리 후 중복 응답은 무시한다. 중간·오류 입력 자체는 단위 테스트가 가능하다. |
| ★ `route_text / group_listeners` | 동기, 각 발화당 최대 1회 | `translate / original` 또는 언어별 대상 목록. 대상 없음은 빈 사전이다. |
| ★ `priority_key` | 동기, 대기열 삽입 시 항목당 1회 | 긴급 0·일반 1, 방 순번, 구간 순번을 담은 튜플을 반환한다. |
| `_speak / translate` | 비동기, 번역 대상 언어당 각 1회 이하 | 모델 호출은 목표 언어 오류 때만 최대 2회다. 실패한 언어만 종료한다. |
| `RoomPlayback.submit / skip` | 비동기 / 동기, 순번과 언어당 둘 중 1회 | `submit`은 `TtsResult` 또는 `None`, `skip`은 `None`이다. `submit`이 인수하면 반환값과 관계없이 바깥에서 다시 `skip`하지 않는다. |
| `select_speaker_voices` / ★ `decide_voice` | 동기, 기본음은 등록부에서 조회하고 초기 계획은 발화당 1회 | 기존 선택기가 기본음 배정에 실패하면 `ValueError`를 받아 `stop` 처리한다. 권한 재검사는 각 요청에 별도로 적용한다. |
| `build_tts_request / VoiceClones.synthesize` | 동기 / 비동기, 허용된 언어당 최초 각 1회 | 빈 번역은 요청을 만들지 않는다. 합성은 `play(bytes)` 0회 이상과 `TtsResult` 1개를 반환한다. 대체는 같은 호출 안에서 처리한다. |
| ★ `decide_fallback / use_default_voice` | 동기, 실패한 복제 시도당 각 0~1회 | 허용된 ID가 있을 때만 같은 언어에서 기본음 1회. `None`이면 재호출하지 않는다. |
| `cancel` | 동기, 확정 대상 ID당 최대 1회 | 반환은 `None`이다. 같은 대상의 중복 취소와 이미 끝난 대상은 무시한다. |

<details>
<summary>★ 함수에 넘길 값과 예외를 받는 쪽</summary>

- `directives.py`에 `decide_directive`와 `priority_key(is_urgent: bool, sequence: int, segment_seq: int = 0) -> tuple[int, int, int]`를 둔다. `stages/glossary.py`의 `route_text(turn: Turn, decision: Directive, *, sound_enabled: bool = False) -> Literal["translate", "original"]`는 번역 가능한 발화에서만 호출한다. [판단 규칙](05-decisions.md#directives)을 따른다.
- `worker.py`의 `group_listeners(speaker_id: str, source_lang: str, people: Sequence[Listener]) -> dict[str, list[str]]`는 자신·같은 언어·통역 해제 대상을 제외한다. 활성 연결의 최신 목록에서 ID로 중복을 제거하고 언어와 ID를 오름차순으로 정렬한다. 정렬은 전송 순위를 바꾸지 않는다.
- `stages/voice.py`의 두 함수는 [음색 시그니처](05-decisions.md#voice)를 따른다. `decide_voice`는 계획만 반환한다. 실제 권한 조회는 기존 `_select_voice`와 `VoiceClones`의 비동기 경로에 둔다. 순수 함수가 등록부를 수정하지 않는다.
- **예외 경계**　★ 함수에서 자료형 오류는 `TypeError`, 필수 값 누락·범위 오류는 `ValueError`다. 호출부에서 해당 작업만 `invalid_input`으로 닫는다. 동의·대상 정보가 부족하면 해당 작업을 허용하지 않는다. 예상된 단계 실패는 결과의 `error_code`로 받는다. 기존 `_run_stage`가 `None`으로 변환하기 전에 실패 원인을 기록한다.
- **인계 시점**　워커가 인자를 검증한 뒤 같은 루프에서 미처리 슬롯을 선점하고 즉시 `await submit(...)` 또는 `skip(...)`을 실행한다. `submit` 진입 후에는 재생기가 청자 정리를 맡는다. 진입 전 예외는 워커가 미처리 슬롯만 `skip`한다. 취소 시 `finally`에서 자신이 소유한 예약·타이머를 해제하고 `CancelledError`를 다시 올린다. 예상 밖 오류는 정리 후 감독 작업에 전파해 관측한다.

</details>

## 같은 파일에서 작업할 때

지호가 `worker.py`에 호출을 연결한다. 상철은 `stages/stt.py`, `stages/glossary.py`, `stages/translation.py`를 맡는다. 소희는 `stages/voice.py`와 GPU 3 모델 입력 규칙을 맡는다. 영민은 `directives.py` 및 `playback.py`와 `voice_playback.py`의 호출·취소를 맡는다. `stages/voice_clone.py`의 권한·샘플 참조는 소희, 실패 후 단일 대체 콜백 연결은 영민이 맡는다. PP-150과 겹치는 전송 함수는 상철의 리뷰 결과를 먼저 반영한다.

**새 함수의 인수와 반환값**　[긴급·취소 판별](05-decisions.md#directives) · [음색과 대체](05-decisions.md#voice) · [단계별 객체](04-data-contracts.md#objects) · [권한 거절과 재시도](07-error-handling.md#fallback)

---

← [02 ①~⑫ 데이터 흐름](02-data-flow.md)　·　[목차](README.md)　·　[04 공통 데이터와 API](04-data-contracts.md) →
