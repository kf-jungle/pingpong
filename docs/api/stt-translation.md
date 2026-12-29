# STT·번역 입출력 형식: 핵심과 결정

> 상태: 팀 확인 중 (2026-12-24, 상철). 통역 워커 안에서 STT와 번역 함수가 주고받는 형식이다.

아래 결정대로 진행하려고 한다. **아니라고 생각하는 항목만 번호와 함께 코멘트로 남겨 주세요.**

## 1. 흐름

말끝 판단(지호) → STT(상철) → 긴급·취소 판별(영민) → 언어별 분배(지호) → 번역(상철) → 음색 결정(소희) → 합성 요청(영민)

- 최종 원문만 번역한다. 말한 언어와 듣는 언어가 같으면 번역하지 않는다.
- 소리 데이터는 JSON에 넣지 않고 함수에 따로 넘긴다.

## 2. 필드

●는 해당 객체의 필드다. 빈 칸은 보내지 않는다. 예시 JSON은 ● 키를 모두 포함하고 `game`, `error_code`만 `null`을 허용한다. 함수에서는 문자열은 `str`, 참거짓은 `bool`, 정수는 `int`, `null`은 `None`이다. 생략 가능한 인수만 아래에 기본값을 적었다.

| 필드 | STT 입력 | STT 출력 | 번역 입력 | 번역 출력 | JSON 타입 | 값·단위 |
|---|:-:|:-:|:-:|:-:|---|---|
| `utterance_id` | ● | ● | ● | ● | string | 발화 ID. 중간·최종·언어별 응답에 같은 값 유지 |
| `participant_id` | ● | ● | ● | ● | string | 방 안의 화자 ID. 청자 ID와 구분 |
| `speak_lang` | ● | ● | | | string | `ko`, `en`, `ja`, `zh` 중 하나 |
| `is_final` | ● | ● | | | boolean | `false` 중간, `true` 최종. 요청값 유지 |
| `source_lang` | | | ● | | string | 인식 결과의 `speak_lang` |
| `target_lang` | | | ● | ● | string | 같은 네 코드 중 원문과 다른 언어 |
| `game` | | | ● | | string 또는 null | 게임 키. 게임 정보가 없으면 `null` |
| `terms` | ● | | ● | | object[] | [발화 시작 시점의 용어](ai-interface.md#합친-용어집-roomroom_idglossaryvn). 없으면 `[]`. Python은 `tuple[Term, ...]`, 생략 시 `()` |
| `text` | | ● | ● | ● | string | 인식문 → 확정 원문 → 번역문. 실패 시 `""`. 빈 결과는 다음 모델에 넘기지 않음 |
| `words` | | ● | | | object[] | Python은 `tuple[Word, ...]`. 시각 미지원 시 `[]` |
| `is_urgent`, `is_cancel` | | ● | ● | ● | boolean | 인식은 두 값 모두 `false`. 번역은 [판별 결과](../agreements/fields.md#v03)를 각각 유지하는 안 |
| `duration_ms` | | ● | | ● | integer | 단계별 경과 시간, 0 이상 밀리초. 미실행은 [품질 이벤트](ai-interface.md#post-internalai-events)에서만 `null` |
| `error_code` | | ● | | ● | string 또는 null | 성공 시 `null`, 실패 시 아래 단계별 오류 코드 |

- `words[]` 원소는 `text: string`, `start_ms: integer`, `end_ms: integer`를 모두 포함한다. 입력 구간 시작 기준 밀리초로 `0 ≤ start_ms ≤ end_ms`다.
- [인식](../../ai-worker/interpretation/stages/stt.py)은 `SttRequest`와 `audio: bytes`(16 kHz 모노 PCM16, 2바이트 단위)를 별도로 받는다. [번역](../../ai-worker/interpretation/stages/translation.py)은 언어당 `TranslationRequest` 하나를 받는다. 두 함수 모두 키워드 인수 `config`는 단계별 `SttConfig` 또는 `TranslationConfig`로 생략 시 모의 설정, `session`은 `aiohttp.ClientSession` 또는 `None`으로 기본값은 `None`이다.

STT 출력

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "speak_lang": "ko",
  "is_final": true,
  "text": "확킬하지 말고 이동하자",
  "words": [{ "text": "확킬하지", "start_ms": 120, "end_ms": 640 }],
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 180,
  "error_code": null
}
```

번역 출력

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "target_lang": "en",
  "text": "Don't confirm the kill, let's move.",
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 210,
  "error_code": null
}
```

실패하면 `text`는 비고 `error_code`에 `STT_TIMEOUT`, `STT_FAILED`, `TRANSLATION_TIMEOUT`, `TRANSLATION_FAILED` 중 하나가 들어간다.

## 3. 결정

| 번호 | 결정 | 이유 | 확인할 사람 |
|:-:|---|---|---|
| 1 | 소리는 16kHz, 모노, 16비트 PCM으로 받는다 | 음성 인식에서 흔히 쓰는 형식이다 | 지호 |
| 2 | 중간 인식은 말이 잠깐 멈췄을 때만 부르고, 발화 처음부터 그때까지의 소리를 통째로 받는다. 최종 인식을 중간 인식보다 먼저 처리한다 | STT 함수가 앞 소리를 기억하지 않아도 되고, 같은 소리를 다시 인식하는 횟수가 줄어든다 | 지호 |
| 3 | 현재는 언어별로 즉시 요청한다. [긴급 번역이 밀릴 때만](../architecture/interpretation/01-roles.md#translation) 지호가 영민의 우선순위를 대기 중인 요청에 반영한다 | 상철은 입력받은 긴급·취소 표시를 번역 결과에 유지한다 | 영민, 지호, 상철 |
| 4 | 번역 결과를 같은 언어를 듣는 사람들에게 나누는 일은 음성 합성 쪽이 한다 | 듣는 사람별 재생 순서를 그쪽이 관리한다 | 영민 |
| 5 | 분담안에서는 지호가 확정 원문과 같은 화자의 직전 인식 성공 원문·재생 상태를 넘기고 영민이 앞말의 지시 여부와 [긴급·취소와 대상 ID](../architecture/interpretation/01-roles.md#directive)를 따로 정한다. 기존 STT의 두 필드는 유지한다. 재생 중단 범위는 [B2](../guide/speech.md#b2)에서 확인한다 | 모두 버리면 취소하지 않은 지시까지 사라진다. 중간 인식은 "취소"여도 최종 인식은 "취소하지 말고 계속 가자"일 수 있고, 이미 멈춘 음성은 되돌릴 수 없다 | 지호, 영민 |
| 6 | `error_code`가 있으면 음성을 합성하지 않는다. 원음 전환은 워커 흐름이 정한다 | 빈 글을 읽지 않기 위해서다 | 영민, 지호 |
| 7 | **미정.** 번역할 때 앞말을 함께 볼지는 시험해 보고 정한다. 쓴다면 번역 쪽(상철)에서 관리한다 | 정확도와 지연을 비교해 봐야 한다 | 없음 |
| 8 | 번역 모델의 출력을 스트리밍으로 받으며, 10글자(임시)가 나오거나 출력이 끝나면 언어를 검사한다. 목표 언어 글자가 하나도 없거나, 영어가 아닌 다른 언어의 글자가 그만큼 많으면 바로 끊고, 지시문에 목표 언어를 다시 적어 한 번만 다시 시도한다. 다시 시키는 말을 발화 자리에 넣으면 모델이 그 말을 번역한다. 또 틀리면 `TRANSLATION_FAILED`다. 영어로 번역할 때는 영어 한 글자를 0.25로 센다. 숫자, 기호, 다른 언어의 글자로 쓰는 용어(한국어 번역의 "AWM")는 세지 않는다. 함수는 완성된 번역문을 한 번에 돌려준다 | 끝까지 기다리지 않아 재시도해도 덜 늦고, 엉뚱한 언어가 재생되는 일을 막는다 | 없음 |
| 9 | 제한 시간은 STT 1초, 번역 1.5초다. 8초가 넘는 말은 번역에만 0.9초가 걸려 1초에서 늘렸다. 번역은 재시도 한 번(8번)까지 합친 시간이다. 값은 환경 변수로 두고, 시험에서 시간 초과가 자주 나오면 늘린다 | 짧으면 정상 결과를 버리고, 길면 이미 늦은 지시가 재생된다 | 지호 |
| 10 | MVP는 프롬프트 하나에 전술 브리핑체와 일상 회화체 규칙을 함께 넣고, 모델이 문장을 보고 고른다. 애매하면 브리핑체로 번역한다. 질문과 부탁에는 대답하지 않고 그대로 번역하게 하고, 번역한 질문을 하나 예로 보여 준다. 이후 프롬프트를 조정하면서 규칙 기반 판별을 붙인다 | 모델을 한 번만 불러도 되고, 어떤 말을 잘못 고르는지 본 뒤 규칙을 만들 수 있다 | 없음 |
