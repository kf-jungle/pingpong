# 04 · 공통 데이터와 API

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

> **참고 · 필요한 필드만 찾기**　[내 인계 구간](README.md#start)에 쓰는 요청과 결과만 대조한다. 공용 필드의 타입과 필수 여부는 [공식 API](../../api/README.md)와 [계약 예시](../../../contracts/README.md)를 따른다. 서버 C 내부 객체의 구성은 개발안이다.

[공유 ID](#identity) · [단계별 객체](#objects) · [서버 A](#network) · [GPU 1 인식](#gpu1) · [GPU 2 번역](#gpu2) · [GPU 3 합성](#gpu3)

<a id="identity"></a>

## 서버 C가 유지하는 값

**현재 코드**　언어 코드는 `ko | en | ja | zh`, 시간은 정수 ms, 외부 시각은 UTC ISO 8601을 쓴다. 타임아웃 계산은 단조 시계를 쓴다. 예시의 `u17`은 식별자를 읽기 쉽게 줄인 값이다. 순번은 ID 문자열에서 읽지 않는다.

| 값 | 생성·유지 | 범위와 규칙 |
|---|---|---|
| `room_id / participant_id` | A → C | 방과 참여자 식별자. 닉네임은 키로 쓰지 않는다. |
| `utterance_id` | 지호 `_begin` | `u_` + UUID hex. 중간·최종 인식, 번역, 합성, 취소가 같은 ID를 쓴다. |
| `sequence` | 지호 `_end` | 방의 말끝 판정 순으로 1부터 증가한다. STT 응답이 뒤바뀌어도 유지한다. |
| `worker_epoch / speaker_sid / listener_sid` | 지호 · 개발안 | 워커 실행 세대와 각 연결 식별자. 기존 연결 객체와 대응시킨다. 이전 세션의 결과를 새 세션에 넣지 않는다. |
| `version / glossary_version` | A 발행, 지호 고정 | 발화 시작 때 언어·게임·용어집 버전을 고정한다. 퇴장·권한 상실·동의 철회는 즉시 재검사한다. |
| `is_urgent / is_cancel / cancel_target_id` | 영민 · 개발안 | 두 bool은 독립이다. 취소 대상은 같은 화자의 이전 ID 또는 `null`이다. 대상 ID는 C 내부에 둔다. |
| `segment_seq / chunk_index` | 개발안 · 지호·영민 | 발화 안의 구간, 합성 시도마다 C가 수신한 조각을 각각 0부터 센다. 단일 구간은 0이다. PCM 본문에 JSON을 섞지 않는다. |
| `deadline_ns / remaining_ms` | 지호 → 영민 · 개발안 | 말끝과 마감은 단조 시계의 정수 ns, 호출 예산은 [버림한 정수 ms](07-error-handling.md#budget)다. 재시도에도 마감을 유지한다. |

<a id="objects"></a>

## 인식·번역·합성 함수의 입출력

**C 내부 공통값**　`U`는 `utterance_id, participant_id`다. `D`는 `is_urgent, is_cancel`이다. `R`은 `duration_ms, error_code`다. 아래 약자는 문서에서만 쓴다. 실제 필드명과 값은 [examples.json](examples.json)의 `flow`에 있다.

| 객체 | 필드 |
|---|---|
| `SttRequest` | U, `speak_lang, is_final, terms[]`. 오디오 바이트는 별도 인수다. |
| `SttResult` | U, `speak_lang, is_final, text, words[]`, D, R. 실제 어댑터에서 단어 시간이 없으면 빈 목록이다. |
| `TranslationRequest` | U, `source_lang, target_lang, text, game, terms[]`, D. 게임명은 없으면 `null`이다. |
| `TranslationResult` | U, `target_lang, text`, D, R. 새 긴급·취소 판단은 하지 않는다. |
| `TtsRequest` | U, `sequence, target_lang, text, voice_sample_id, default_voice_id`, D |
| `TtsResult` | U, `target_lang, sample_rate_hz`, D, R. 성공하면 24000, 실패하면 `null`이다. PCM은 콜백으로 따로 온다. |

<a id="fields"></a>

### 필드별 타입과 기본값

현재 [STT](../../../ai-worker/interpretation/stages/stt.py)·[번역](../../../ai-worker/interpretation/stages/translation.py)·[합성](../../../ai-worker/interpretation/stages/tts.py) 객체는 위 표의 필드를 그대로 쓴다. 아래 표에서 **기본값 ‘필수’는 생략 불가**다. `?`는 키를 보내되 값이 `null`일 수 있다는 뜻이다. `[]`는 JSON 배열이며 단계의 `terms / words`는 Python 튜플로 바꾼다. 정수 필드에는 `true / false`를 넣지 않는다.

<details>
<summary>현재 코드 · 인식, 번역, 합성 요청과 결과, Word, Term</summary>

| 적용 객체와 필드 | 타입 | 기본값 | 생성 주체와 조건 |
|---|---|---|---|
| 6개 객체의 `utterance_id / participant_id` | 각각 str | 필수 | 지호가 발급·연결한 값. 응답자는 요청값을 그대로 복사 |
| STT 양쪽 `speak_lang / is_final` | str / bool | 필수 | 지호가 발화 시작 언어와 요청 종류를 지정하고 상철이 보존 |
| STT·번역 요청 `terms` | Term[] | 생략 시 `[]` | 지호가 발화 시작 설정에서 가져온다. `null` 불가 |
| `Term.term_id / layer / source_text / source_lang` | 각각 str | 필수 | A의 용어집 원본을 지호가 읽고 상철이 필터링 |
| `Term.translations` | dict[str, str] | 필수 | A의 언어별 표기. 해당 언어가 없으면 강제 적용하지 않음 |
| STT 결과 `words` | Word[] | 필수 | 상철이 생성. 시간 정보 미지원 시 `[]` |
| `Word.text / start_ms / end_ms` | str / int / int | 필수 | 상철이 발화 시작 기준으로 `0 ≤ start_ms ≤ end_ms` 보장 |
| 번역 요청 `source_lang / game` | str / str? | 필수 | 지호가 원문 언어와 게임을 전달. 미지정 게임은 `null` |
| 번역·합성 양쪽 `target_lang` | str | 필수 | 지호의 언어별 분배 결과. 상철·영민·소희가 유지 |
| STT·번역 결과, 번역·합성 요청 `text` | str | 필수 | 상철이 결과 생성, 지호·영민이 다음 단계에 전달. 공백만 있으면 후속 요청 없음 |
| STT 결과와 번역·합성 양쪽 `is_urgent / is_cancel` | 각각 bool | 필수 | 현재 STT는 각각 `false`를 명시. 개발안의 번역 요청부터 영민 판정값을 복사 |
| 합성 요청 `sequence` | int | 필수 | 지호의 말끝 순번을 영민이 복사. 1 이상 |
| 합성 요청 `voice_sample_id / default_voice_id` | str? / str | 필수 | 소희의 승인 계획을 영민이 적용. 기본음이면 샘플은 `null`. `stop`이면 요청 자체가 없음 |
| 합성 결과 `sample_rate_hz` | int? | 필수 | 소희의 어댑터가 성공 시 `24000`, 실패 시 `null` 반환 |
| 세 결과의 `duration_ms / error_code` | int / str? | 필수 | 각 단계가 0 이상 경과 시간과 [단계 오류](07-error-handling.md#logs)를 반환. 성공은 `null` |

</details>

<details>
<summary>서버 C 개발안 · 화자, 청자, 판정, 음색과 작업 상태</summary>

아래 값은 워커 내부에서만 쓴다. 자료형 오른쪽의 `=`가 없는 필드는 모두 필수다. 등호가 있는 값은 새 객체를 만들 때마다 초기화한다. 공용 HTTP·Redis 필드에는 추가하지 않는다. [공통 타입 파일](03-functions.md#handoff)은 지호가 관리한다. 아래 담당은 값을 생성하는 사람이다. `Turn`부터 `VoicePlan`까지와 `StageContext`·`Chunk`는 불변 데이터 클래스다. 배열은 생성 시 튜플로 복사한다.

| 객체와 담당 | 필드 및 타입 | 제약 |
|---|---|---|
| `RuleSet` · 영민 | `game: str?` · `source_lang: str` · `urgent, cancel_only, instructions, sounds: str[]` · `corrections: (str, str)[]` | [게임·발화 언어별 규칙](05-decisions.md#directives). 빈 규칙은 각 배열이 비어 있다. |
| `Turn` · 지호 | `room_id, worker_epoch, participant_id, speaker_sid, utterance_id, text: str` · `sequence: int` · `is_final: bool = true` · `error_code: str? = null` | 같은 방·워커·화자 연결을 비교한다. 최종 전용 예시를 읽을 때만 두 기본값을 쓴다. 실제 STT 변환은 두 키를 항상 명시한다. |
| `Previous` · 지호 | `turn: Turn` · `pending, is_instruction: bool` | 인수 전체가 `null`이면 후보 없음. 직전 결과가 불명확하면 취소 불가 |
| `Listener` · 지호 | `participant_id, listen_lang: str` · `interpretation_on: bool` | 분배용이다. 송출 시 실제 연결의 `listener_sid: str`을 추가로 확인 |
| `Directive` · 영민 | `action: str` · `is_urgent, is_cancel: bool` · `cancel_target_id: str?` | `wait / skip / cancel_only / translate`. 취소가 참일 때만 대상 ID가 있음 |
| `VoiceState` · 지호·소희 | `active, access_denied, clone_consent, voice_clone_on, redis_synced: bool` · `voice_sample_id, default_voice_id: str?` · `ready_ids: str[]?` | 지호의 연결·설정과 소희의 음색 정보로 영민이 조립한다. [참가·복제 권한](07-error-handling.md#access)을 구분한다. `null`은 미조회, `[]`는 준비 항목 없음 |
| `VoicePlan` · 소희 | `mode: str` · `voice_sample_id, default_voice_id: str?` · `allow_default_retry: bool` | `clone / default / stop`. 중단 시 두 ID는 `null`이고 대체 불허 |
| `decide_fallback` 인수 · 영민 | `active, access_denied, cancelled: bool` · `emitted_bytes, retries, remaining_ms, listener_count: int` | 네 정수 모두 0 이상. `retries`는 0 또는 1. 상태 스냅샷과 계획을 소희의 함수에 전달 |
| `StageContext` · 지호 | `room_id, worker_epoch, speaker_sid, utterance_id: str` · `sequence, version, glossary_version, ended_at_ns, deadline_ns: int` · `target_lang: str? = null` · `segment_seq: int = 0` | 말끝에서 생성한다. 언어별로 `target_lang`만 바꾼 사본을 쓴다. 버전은 0 이상, 시각은 같은 단조 시계다. |
| `Chunk` · 영민 | `context: StageContext` · `attempt, chunk_index: int` · `pcm: bytes` | 언어 지정 필수. 빈 바이트는 건너뛴다. 서버 C 안에서만 쓰며 GPU에 순번을 요구하지 않는다. |
| 스트림 위치 · 영민 | `attempt, chunk_index, emitted_bytes: int = 0` · `cancelled: bool = false` | 시도별로 조각 순번과 바이트 수를 센다. 청자별 소비 위치를 생산 위치와 분리한다. |

</details>

**수신 검증**　ID는 비어 있지 않은 문자열, 순번은 1 이상, 소요 시간은 0 이상의 정수 ms다. 필수 키가 빠졌거나 두 표시가 불리언이 아니면 해당 작업을 거절한다. 취소 대상은 현재 ID와 달라야 하며, 같은 화자·같은 연결의 앞선 발화인지 다시 확인한다.

<details>
<summary>발화 u17의 판정과 음색 예시 펼치기</summary>

**사용 예시**　`u17`에서 STT의 기본값은 둘 다 `false`다. ⑥ 뒤에 영민이 지시를 판별하고 ⑨ 전에 소희가 음색을 결정한다.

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

</details>

<a id="network"></a>

## 서버 C에서 A로 보내는 HTTP 요청

세 POST의 [요청·응답 예시](examples.json)는 `worker_api`에 있다. `/api/v1` 접두어 없이 JSON 본문과 `Authorization: Bearer <worker_token>`을 쓴다. 모델 호출 세션과 인증 헤더를 분리한다.

| 요청 | 필수 본문 | 성공 | 실패 시 동작 |
|---|---|---|---|
| `/internal/voice-clones/check` | `room_id, participant_id, voice_sample_id`. 샘플이 `null`이면 현재 참가 유효성만 확인한다. | 204, 본문 없음 | 403은 차단, 409는 복제만 불허. 확인 실패 시 [기본음 허용 조건](07-error-handling.md#access)을 따른다. |
| `/internal/voice-clones/reference` | 위와 같은 필드. 사용 승인된 샘플 ID를 보낸다. | 200, `voice` 또는 `ref_audio` 한 개 | 403은 차단. 409·통신 실패·잘못된 주소·이중 응답은 복제 불가로 처리한다. |
| `/internal/ai-events` | `events[]`. 항목은 `event_id, type, room_id, at, data` | 204, 본문 없음 | 응답 유실·일시 장애는 같은 ID로 재전송. 422·501이면 묶음을 나눠 거절된 항목만 격리한다. |

`check`와 `reference`는 각각 최대 150ms를 사용한다. 준비 조회 예산은 `min(150, timeout_ms // 4)`다. 진행 중 권한 확인 주기는 코드상 0.5초다. 철회 이벤트를 먼저 받으면 즉시 중단한다. `voice`는 `pp_` 뒤 소문자 16진수 32자리다. `ref_audio`는 서울 리전 S3의 HTTPS 주소로, 현재 샘플과 일치하는 `/voice-staging/{sample_id}` 경로와 쿼리를 확인한다. 사용자 정보·별도 포트·프래그먼트·리다이렉트는 허용하지 않는다. 서명 URL을 로그에 남기지 않는다.

| 지원 이벤트 | `data` | 측정 단위 |
|---|---|---|
| `interpretation.status` | `participant_ids[]`, `state = ok / failed / recovered`, `stage = stt / translation / tts / null` | 영향을 받는 사람에게 즉시 알린다. |
| `quality.recorded` | `utterance_id, source_lang, target_lang, speech_ended_at, endpoint_detected_at, stage_ms, total_ms, result, failed_stage` | 발화와 목표 언어당 한 건. 같은 언어에서는 첫 송출 기준이다. |

`stage_ms` 안에는 `stt, translation, tts`를 넣고 실행하지 않은 단계는 `null`로 둔다. `result`는 `interpreted / original / live / skipped`다. `interpreted`이면 `total_ms`는 0 이상의 필수 정수다. `failed_stage`는 실패 단계 또는 `null`이다. 원문·번역문·PCM·목소리 ID는 품질 이벤트에 넣지 않는다. 기준 서버에서 `voice_clone.status`가 섞이면 묶음 전체가 501이다. 워커 송신·복구 경로의 실서버 검증은 별도다.

근거는 [VoiceCloneController](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java)와 [AiEventController](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/call/AiEventController.java)다. 송신자는 빈 이벤트 묶음과 정의되지 않은 필드를 보내지 않는다.

## GPU에 실제로 보내는 값

[인식·번역 명세](../../api/stt-translation.md) · [음색 규격](../../api/tts-voice.md) · [TTS 호출 규격](../../api/tts-room-functions.md) · [모델 요청 예시](examples.json)

<a id="gpu1"></a>

**GPU 1 · 음성 인식**　`POST {STT_URL}/audio/transcriptions`. 기본 설정은 `fake`다. `vllm` 선택 시 설정된 기본 URL을 사용하며 `/v1`을 중복해서 붙이지 않는다.

- `multipart/form-data`에 `model, language, temperature=0, response_format=json, file`을 넣는다. 16kHz 모노 PCM16을 WAV로 감싸 전송한다.
- `STT_SEND_TERMS=true`이고 모델이 힌트를 지원할 때만 `prompt`에 후보 단어를 넣는다. 기본은 꺼져 있다. 방 용어집의 “확킬”, “개피”는 여기에서 인식 후보로만 쓰인다.
- 응답 `{"text":"확킬하지 마!"}`에 C의 어댑터가 발화·화자 ID를 연결한다. 빈 인식과 실패는 구분한다. `STT_TIMEOUT / STT_FAILED`는 해당 발화만 종료한다. 허용된 원음 대체 여부는 별도로 판단한다.

<a id="gpu2"></a>

**GPU 2 · 번역**　`POST {TRANSLATION_URL}/chat/completions`. `model, messages, max_tokens=128, temperature=0, stream=true, chat_template_kwargs.enable_thinking=false`를 전송한다.

- `Term`은 `term_id, layer, source_text, source_lang, translations`다. `terms_between`으로 방향과 방별 우선순위를 적용하고 `find_terms`로 원문 일치와 유사 후보를 구분한다. “확킬 → finish off”를 반영하고 원문에 없는 “개피”는 강제로 넣지 않는다.
- SSE의 `choices[0].delta.content`를 모은다. 종료 사유가 `stop`이고 문장이 비어 있지 않아야 한다. 목표 언어 오류는 같은 시간 예산 안에서 한 번만 재시도한다. `TRANSLATION_TIMEOUT / TRANSLATION_FAILED`는 해당 언어에만 적용한다. [V07](../../agreements/README.md#v07)의 금지는 번역 지시문에 넣고 시험 문장과 대조한다. 현재 번역 결과에서 금지 누락을 자동 판정하거나 그 이유로 재호출하는 로직은 없다.
- `is_urgent`와 `is_cancel`은 C가 대기 순서와 취소에 쓴다. 번역 어댑터가 요청값을 결과에 보존한다. “하지 마”의 금지 의미는 별도로 번역에서 유지한다.

<a id="gpu3"></a>

**GPU 3 · 합성**　`VOICE_CLONE_URL`과 `VOICE_DEFAULT_URL`은 각각 완성된 POST 주소다. 실제 모델 요청 샘플은 `examples.json → provider_samples`에 있다.

| 항목 | 등록 음색 | 기본 음색 |
|---|---|---|
| `task_type` | `Base` | `CustomVoice` |
| 음색 입력 | A가 승인한 `voice` 또는 `ref_audio` 중 하나, `x_vector_only_mode=true` | `default_01~04`를 순서대로 `ryan, vivian, aiden, serena`에 매핑 |
| 형식 | `response_format=pcm, stream_format=audio` | PCM은 `stream=true, stream_format=audio`. 완성 WAV는 `stream=false` |
| 공통 | 최대 512자의 `input`, `language`에 `Korean / English / Japanese / Chinese` 사용 | `max_new_tokens=375`. 발화 ID·동의 정보·분석한 F0는 모델 입력에서 제외 |

PCM은 24kHz 모노 16비트 리틀엔디언이다. HTTP 응답은 200과 `audio/pcm` 또는 `application/octet-stream`을 확인한다. 20ms는 960바이트다. 네트워크 청크는 프레임 중간에서 끊길 수 있어 남은 바이트를 이어 붙인다. 기준 재생기는 `PLAYABLE_BYTES=48000`만큼 모으거나 짧은 문장이 끝나면 재생을 시작한다. 이는 **오디오 1초 분량**이며 매번 1초를 기다리는 타이머와 다르다. `TTS_TIMEOUT / TTS_FAILED`가 나면 [기본음 대체 조건](07-error-handling.md#fallback)을 적용한다.

---

← [03 함수와 파일별 담당](03-functions.md)　·　[목차](README.md)　·　[05 긴급·취소와 음색 판단](05-decisions.md) →
