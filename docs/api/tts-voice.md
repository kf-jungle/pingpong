# TTS 기본 목소리 ID와 배정 규칙

> 상태 · 팀 확인 전. [PP-7](https://github.com/kf-jungle/pingpong/issues/35)의 기본 목소리 규격 초안이다. [지호의 TTS·입장 함수 초안](https://github.com/kf-jungle/pingpong/pull/133)의 4.1절과 5절에서 사용하는 `default_voice_id`의 값과 배정 규칙을 정한다.

## 1. 표시

| 근거 | 뜻 |
| --- | --- |
| 명세 | 기존 팀 명세에 있는 값이나 규칙 |
| 제안 | PP-7과 지호의 TTS·입장 함수 초안에서 검토할 값이나 규칙 |

## 2. 호출 순서

| 단계 | 담당 | 하는 일 |
| --- | --- | --- |
| 입장 | API 서버 | 참여자 번호를 배정하고, 번호에 해당하는 `default_voice_id`를 Redis 방 상태의 참여자 항목에 기록한다. |
| 번역 완료 | 통역 워커 | 번역 결과의 `participant_id`로 방 상태에서 화자를 찾는다. 번역 결과, `sequence`, 목소리 ID 두 개를 TTS 함수에 전달한다. |
| 합성 | TTS | 준비된 샘플이 있으면 복제 목소리를 사용한다. 샘플이 없거나 첫 음성 조각 전에 복제 합성이 실패하면 화자의 기본 목소리를 사용한다. |

## 3. 기본 목소리 배정

입력과 출력

| 필드 | 타입 | 뜻 | 근거 |
| --- | --- | --- | --- |
| `participants[].participant_id` | string | 현재 방의 참여자 ID | 명세 |
| `participants[].number` | integer | 방 안에서 쓰는 참여자 번호 | 명세 |
| `participants[].default_voice_id` | string | 방 상태에 저장하고 TTS 입력으로 넘기는 기본 목소리 ID | 제안 |

규칙

| 번호 | 규칙 | 근거 |
| --- | --- | --- |
| V1 | 방 안 참여자 번호 1~4에 `default_01`~`default_04`를 배정하고 5번부터 같은 순서로 반복한다. 5번은 `default_01`, 6번과 10번은 `default_02`다. | 제안 |
| V2 | 4인 점검용 방에서 새 참여자는 사용 중인 번호와 겹치지 않는 번호를 받는다. 같은 `participant_id`로 재연결하면 번호와 기본 목소리를 유지한다. 퇴장이 확정된 번호는 새 참여자에게 배정할 수 있다. | 제안 |
| V3 | [방 상태](ai-interface.md#4-redis-spring-boot가-쓰고-워커가-읽음)는 API 서버가 쓰고 워커가 읽는다. 워커는 화자의 `default_voice_id`를 TTS에 그대로 넘긴다. | 명세 · 제안 |

배정 예시

| 참여자 번호 | 참여자 ID 예시 | 기본 목소리 ID |
| --- | --- | --- |
| 1 | `p_1` | `default_01` |
| 2 | `p_2` | `default_02` |
| 3 | `p_3` | `default_03` |
| 4 | `p_4` | `default_04` |

## 4. TTS 합성

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
| --- | --- | :-: | --- | --- |
| `utterance_id` | string | O | 번역 결과의 발화 ID | 제안 |
| `participant_id` | string | O | 번역 결과의 화자 ID | 제안 |
| `sequence` | integer | O | 방 안에서 말한 순서 번호 ([TTS·입장 함수](tts-room-functions.md#41-tts-합성)의 T8) | 제안 |
| `target_lang` | string | O | 번역 결과의 목표 언어 (`ko`, `en`, `ja`, `zh`) | 제안 |
| `text` | string | O | 합성할 번역문 | 제안 |
| `is_urgent` | boolean | O | 번역 결과의 긴급 표시 | 제안 |
| `is_cancel` | boolean | O | 번역 결과의 앞 지시 취소 표시 | 제안 |
| `voice_sample_id` | string 또는 null | O | 복제가 켜져 있고 준비 완료된 샘플의 ID. 사용할 샘플이 없으면 `null`. | 제안 |
| `default_voice_id` | string | O | 방 상태에 배정된 화자의 기본 목소리 ID | 제안 |

출력과 오류는 [TTS·입장 함수 4.1절](tts-room-functions.md#41-tts-합성)을 따른다.

규칙

| 번호 | 규칙 | 근거 |
| --- | --- | --- |
| V4 | 성공한 번역 결과에서 `duration_ms`와 `error_code`를 뺀 뒤 `sequence`와 목소리 ID 두 개를 더한다. 화자와 청자의 언어가 같으면 원음을 사용한다. | 명세 · 제안 |
| V5 | 복제가 꺼져 있거나, 샘플이 없거나, 준비 중이거나, 준비에 실패했으면 `voice_sample_id`를 `null`로 보낸다. TTS는 처음부터 `default_voice_id`로 합성한다. | 제안 |
| V6 | 복제 합성이 첫 음성 조각을 보내기 전에 실패하고 시간이 남아 있으면, TTS가 같은 호출 안에서 `default_voice_id`로 한 번 합성한다. 기본 목소리 합성도 실패하면 오류를 반환하고, 원음 전환은 워커가 결정한다. | 제안 |

입력 예시 · 기본 목소리

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "sequence": 1,
  "target_lang": "en",
  "text": "Don't confirm the kill, let's move.",
  "is_urgent": false,
  "is_cancel": false,
  "voice_sample_id": null,
  "default_voice_id": "default_01"
}
```

[기본 목소리 요청](../../contracts/stages/tts.request.json)과 [복제 목소리 요청](../../contracts/stages/tts.clone.request.json)은 모의 합성 함수에서 읽을 JSON 예시다. 복제 요청은 `voice_sample_id`에 `vs_123`을 넣고 같은 기본 목소리 ID를 전달한다. 통합 점검에서 [STT·번역 예시](stt-translation.md)의 발화·화자 ID가 이어지는지, 재연결 후에도 배정이 유지되는지, 복제 실패 시 같은 화자의 기본 목소리를 쓰는지 확인한다.

## 5. 미정

| 항목 | 정하는 시점 |
| --- | --- |
| 목표 언어별로 기본 목소리 ID에 연결할 모델 음색 | TTS 모델 선정 후 |
| TTS 제한 시간 | 실제 모델 지연 측정 후 |

## 6. PP-17 로컬 합성 확인

검증 후보는 Qwen3-TTS 1.7B CustomVoice다. 한국어·영어·일본어·중국어에서 같은 참여자에게 같은 음색을 쓴다. [모델별 매핑](../../ai-worker/interpretation/stages/qwen_voice.py)의 순서는 `default_01`부터 Ryan, Vivian, Aiden, Serena다. 일본어 예문에서 Ono Anna가 문장 뒤에 다른 말을 덧붙인 사례가 있어 네 번째 음색을 Serena로 바꿨다.

Apple Silicon에서 아래 두 명령을 별도 터미널의 `ai-worker/`에서 실행한다. 모델 서버와 가중치는 워커 배포 이미지에 포함하지 않는다. 검증한 [모델 리비전](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit/tree/41d3337e8b7f2843a75841595fc14e4b9a7a4b96)을 내려받았다면 두 번째 명령의 모델 이름 대신 해당 디렉터리의 절대 경로를 지정해도 된다.

```sh
uvx --python 3.12 --from 'mlx-audio[server]==0.6.13' mlx_audio.server --host 127.0.0.1 --port 18717 --tts-max-batch-size 1 --allowed-origins http://127.0.0.1:18717
```

```sh
output=$(mktemp -d)
uv run --frozen python -m scripts.check_default_voices --model mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit --output "$output"
echo "$output"
```

- [검증 스크립트](../../ai-worker/scripts/check_default_voices.py)는 방 상태와 번역 계약 예시에서 요청을 만들고 로컬 서버에 고정 문장·목표 언어·모델 음색을 보낸다. 녹음이나 실제 대화는 사용하지 않는다.
- 출력은 언어, 기본 목소리 ID, 음색, 합성 요청부터 첫 조각까지 걸린 시간(ms), PCM 바이트 수, 체크섬 앞 12자리 순이다. 로컬 MLX 서버에서는 WAV 전체를 한 조각으로 받는다. 통화 지연은 따로 측정한다.
- 마지막에 음색마다 원본의 평균 크기와 -20 dBFS로 맞추는 배율, 그 배율에서 잘리는 표본의 비율을 출력한다. 모델이나 음색을 바꾸면 이 값을 `qwen_voice.py`의 `GAINS`에 적는다. 만들면서 재생하므로 문장마다 크기를 재지 않는다. 실제 서버로 재려면 `--model` 대신 `--url`에 CustomVoice의 `/v1/audio/speech` 주소를 넣는다.
- WAV 16개가 모두 나오는지 확인하고 각 언어의 네 파일을 직접 듣는다. 자동 검사는 무음, 형식 오류, 같은 언어에서 완전히 동일한 출력, 예문 길이 이상을 잡는다. 발음과 추가 발화는 청취로 확인한다. 0.4~4초 길이 검사는 이 네 예문에만 적용한다.
- `synthesize_default`는 24 kHz 모노 PCM16을 만들어지는 대로 재생 콜백에 넘긴다. 제한 시간은 첫 조각까지만 잰다. 복제 모델과 실제 통화 워커에 붙이는 작업은 별도다. 기존 `stages/tts.py`의 모의 함수는 그대로 유지한다.
