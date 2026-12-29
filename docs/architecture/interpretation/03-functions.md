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

## 같은 파일에서 작업할 때

지호가 `worker.py`에 호출을 연결한다. 상철은 `stages/stt.py`, `stages/glossary.py`, `stages/translation.py`를 맡는다. 소희는 `stages/voice.py`와 GPU 3 모델 입력 규칙을 맡는다. 영민은 `directives.py` 및 `playback.py`와 `voice_playback.py`의 호출·취소를 맡는다. `stages/voice_clone.py`의 권한·샘플 참조는 소희, 실패 후 단일 대체 콜백 연결은 영민이 맡는다. PP-150과 겹치는 전송 함수는 상철의 리뷰 결과를 먼저 반영한다.

**새 함수의 인수와 반환값**　[긴급·취소 판별](05-decisions.md#directives) · [음색과 대체](05-decisions.md#voice) · [단계별 객체](04-data-contracts.md#objects) · [권한 거절과 재시도](07-error-handling.md#fallback)

---

← [02 ①~⑫ 데이터 흐름](02-data-flow.md)　·　[목차](README.md)　·　[04 공통 데이터와 API](04-data-contracts.md) →
