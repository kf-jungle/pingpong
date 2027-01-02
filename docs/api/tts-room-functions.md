# TTS·입장 함수 입출력 형식

> 상태: 제안 (2026-12-24 작성, 2026-12-27 수정, 지호). 통역 워커가 부르는 TTS 함수와, Spring Boot 안에서 지호와 영민의 코드가 서로 부르는 입장 함수의 형식이다. 노션 사본이 아니다.

## 1. 표시

| 근거 | 뜻 |
|---|---|
| 명세 | `docs/api/`의 팀 명세에 있는 값 |
| 제안 | 담당자가 제안하는 값. 확정 전 |
| 추측 | 근거 문서 없이 채운 값. 확정된 사실이 아니다 |
| 미정 | 값이 없다. [8장](#8-미정)에 모았다 |

- 규칙은 `T`(TTS), `C`(취소), `K`(건너뛰기), `S`(방 상태), `R`(입장), `X`(문서 사이의 조건), `U`(미정)로 시작하는 번호로 가리킨다.
- 필드의 "필수"가 `O`면 항상 보낸다. 값이 없을 수 있는 필드는 타입에 `null`을 적었다.

## 2. 함수 목록

| 함수 | 하는 일 | 만드는 사람 | 부르는 쪽 | 실행되는 곳 | 형식의 근거 |
|---|---|---|---|---|:-:|
| [TTS 합성](#41-tts-합성) (이름 미정) | 번역문을 음성으로 만든다 | 소희 · 음색·모델 / 영민 · 호출·재생 | 통역 워커(지호) | `ai-worker/` (Python) | 제안 |
| [`cancel`](#42-cancel) | 취소된 발화의 재생하지 않은 음성을 버린다 | 영민 | 통역 워커(지호) | `ai-worker/` (Python) | 추측 |
| [`skip`](#43-skip) | 합성 음성이 없는 순서 번호를 알리고, 대신 들려줄 원음이 있으면 함께 넘긴다 | 영민 | 통역 워커(지호) | `ai-worker/` (Python) | 제안 |
| [`currentUser`](#61-currentuser) | 요청한 사람을 확인한다 | 지호 | 입장 API(영민, 지호, 상철) | `backend/` (Java) | 추측 |
| [`issueTokens`](#62-issuetokens) | 입장에 필요한 토큰을 발급한다 | 지호 | 입장 처리(영민) | `backend/` (Java) | 추측 |
| [`isActive`](#63-isactive) | 지금 방에 있는 참여자인지 확인한다 | 영민 | `RoomTokenService.find`(지호) | `backend/` (Java) | 제안 |
| [`onDisconnected`](#64-ondisconnected) | 끊긴 참여자의 연결 상태를 다시 확인한다 | 영민 | 웹훅 처리(지호), 방 WebSocket 종료 처리(영민) | `backend/` (Java) | 제안 |
| [`disconnect`](#65-disconnect) | 참여자의 연결을 끊는다 | 지호 | 퇴장·내보내기 처리(영민) | `backend/` (Java) | 제안 |
| [`RoomTokenService.find`](#66-room_token으로-참여자-찾기) | `room_token`으로 참여자를 찾는다 | 지호 | REST 인증 필터(지호), WebSocket 연결 처리(소희) | `backend/` (Java) | 제안 |
| [`joinRoom`](#67-joinroom) | 참여자를 저장하고 입장 응답을 만든다 | 영민 | 입장 API(영민, 지호, 상철) | `backend/` (Java) | 제안 |

## 3. 호출 순서

| 흐름 | 순서 |
|---|---|
| 통역 | 말끝 판단과 `sequence` 매기기(지호) → STT(상철) → 긴급·취소 판별(영민) → 언어별 번역(상철) → 음색 결정(소희) → 언어별 합성 요청(영민) → 재생(영민). 합성하지 않는 언어는 `skip`(영민) |
| 취소 | 확정 원문과 직전 후보 전달(지호) → 대상 발화 ID 판별(영민) → 워커 연동(지호) → 취소 적용(영민) |
| 입장: 방 생성, 초대 입장 | 입장 요청 → 방과 권한 확인(영민) → `currentUser`(지호) → `joinRoom`(영민) |
| 입장: 1:1 통화, 음성 채널 | 입장 요청 → 입력 확인(API 담당) → `currentUser`(지호) → 권한 확인(API 담당) → `joinRoom`(영민). DM 참여자, 통화 수신자, 서버 멤버인지 확인하려면 요청한 사람을 먼저 알아야 한다 |
| `joinRoom` 안 | 참여자와 방 상태 저장(영민) → `issueTokens`(지호) → 워커와 방 전체에 `participant.joined` 알림(영민) → 입장 응답(영민) |
| 토큰 재발급 | 재발급 요청 → `room_token` 확인(지호) → `isActive`(영민) → LiveKit 토큰 발급(지호) |
| 연결 끊김 | LiveKit 퇴장 웹훅의 서명 확인과 워커 거르기(지호), 또는 방 WebSocket 종료(영민) → `onDisconnected`(영민) → 통화와 방 WebSocket이 모두 끊겼으면 재접속 기한 60초를 DB에 저장(영민) → 기한이 지나면 다시 확인하고 퇴장 저장(영민) → `disconnect`(지호) |
| 퇴장·내보내기 | 퇴장 요청 → `room_token` 확인(지호) → `isActive`(영민) → 참여자 상태 변경과 DB 커밋(영민) → `disconnect`(지호) |

## 4. TTS 함수

### 4.1 TTS 합성

필수 키는 생략하지 않는다. `null`은 명시한 필드에서만 허용한다. [현재 함수의 인수와 대체 조건](../agreements/fields.md#v10), [GPU로 넘기는 모델 입력](voice-sample.md#통화-중-워커-c--gpu)을 함께 확인한다. 아래 TTS 형식은 서버 C 내부의 요청과 결과다.

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 발화 ID | 제안 |
| `participant_id` | string | O | 말한 사람의 참여자 ID | 제안 |
| `sequence` | integer | O | 방 안에서 말한 순서 번호 (T8) | 제안 |
| `target_lang` | string | O | 합성할 언어. `ko`, `en`, `ja`, `zh` | 제안 |
| `text` | string | O | 번역문. 빈 문자열은 보내지 않는다 | 제안 |
| `is_urgent` | boolean | O | 긴급한 말인지 | 제안 |
| `is_cancel` | boolean | O | 앞 지시를 거두는 말인지 | 제안 |
| `voice_sample_id` | string 또는 null | O | 화자의 목소리 샘플 ID. 복제를 껐거나 준비되지 않았으면 `null` | 제안 |
| `default_voice_id` | string | O | 화자의 기본 음성 ID | 제안 |

출력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 입력과 같은 값 | 제안 |
| `participant_id` | string | O | 입력과 같은 값 | 제안 |
| `target_lang` | string | O | 입력과 같은 값 | 제안 |
| `sample_rate_hz` | integer 또는 null | O | 음성의 샘플레이트. 성공이면 `24000`, 실패면 `null` | 제안 |
| `is_urgent` | boolean | O | 입력과 같은 값 | 제안 |
| `is_cancel` | boolean | O | 입력과 같은 값 | 제안 |
| `duration_ms` | integer | O | 0 이상 밀리초. 제안은 첫 조각까지(T4 실패 시 실패까지). [현재 복제 경로](../../ai-worker/interpretation/stages/voice_clone.py)는 결과 반환 시점의 경과 시간을 기록하므로 첫 재생 지연과 구분한다 | 제안 |
| `error_code` | string 또는 null | O | 실패 이유. 성공이면 `null` | 제안 |

음성은 JSON에 넣지 않고 출력과 따로 전달한다. 받는 쪽은 T7의 재생기다.

| 항목 | 값 | 근거 |
|---|---|:-:|
| 전달 방식 | 만들어지는 대로 조각으로 나누어 전달 | 제안 |
| 샘플레이트 | 24kHz | 제안 |
| 채널 | 모노 | 제안 |
| 표본 형식 | 16비트 PCM (signed, little-endian) | 제안 |

오류

| `error_code` | 조건 | 근거 |
|---|---|:-:|
| `TTS_TIMEOUT` | 제한 시간 안에 첫 음성 조각이 나오지 않음 | 제안 |
| `TTS_FAILED` | 그 밖의 실패 | 제안 |

규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| T1 | 듣는 사람마다가 아니라 목표 언어마다 한 번 부른다. 같은 언어를 듣는 사람들에게 나누는 일은 TTS 쪽이 한다 | 제안 |
| T2 | 번역 출력의 `error_code`가 `null`이 아니면 부르지 않는다 | 제안 |
| T3 | `voice_sample_id`가 `null`이면 처음부터 `default_voice_id`의 음성으로 합성한다. 복제 음성 합성이 첫 조각 전에 실패하면 소희가 기본음 대체 여부를 정한다. 허용되고 시간이 남았을 때 영민이 `default_voice_id`로 한 번만 다시 요청한다 ([PR #135](https://github.com/kf-jungle/pingpong/pull/135)의 V5, V6). 두 합성은 제한 시간 하나를 함께 쓰고, 값은 U2에서 정한다 | 제안 |
| T4 | 기본 음성 합성이 첫 조각 전에 실패하면 다시 합성하지 않고, 음성 없이 `error_code`를 채워 돌려준다. T3에 따라 다시 합성한 경우와, 복제 음성 합성이 첫 조각 전에 실패했는데 남은 시간이 없는 경우도 같다. 이때 `duration_ms`는 호출부터 실패할 때까지 걸린 시간이다 (추측) | 제안 |
| T5 | 조각을 보내던 중에 실패하면 전달을 멈추고 `TTS_FAILED` 오류를 낸다. 그 발화의 남은 조각은 워커가 아니라 재생 쪽(영민)이 버린다 (팀 노션 "TTS와 목소리 복제 상세 설계" 05항). 조각을 넘기는 방법은 T7을 따른다 | 제안 |
| T6 | 실패했을 때 원음으로 바꿀지는 워커가 정한다 | 제안 |
| T7 | 방마다 재생기 하나를 두고, 재생기는 듣는 사람마다 재생 대기열을 관리한다. TTS는 음성 조각을 재생기에 넘긴다. 말한 사람과 통역을 끈 사람(`interpretation_on`이 `false`)에게는 넣지 않고 그 번호를 넘어간다 | 제안 |
| T8 | `sequence`는 워커가 발화마다 매기는 번호다. 방 안의 모든 사람이 번호 하나를 이어서 쓰고, 말이 끝났다고 판단한 순서대로 1부터 1씩 커진다. 음성 명령의 질문에 답할 차례인 말은 통역할 글이 정해진 뒤에 매기고, 그 사이 같은 사람이 한 다음 말도 그 뒤에 매긴다([PP-36](../features/PP-36.md)). 말을 시작한 순서로 매기면 먼저 시작한 긴 말이 끝날 때까지 뒤의 짧은 말이 재생되지 않는다. 같은 발화를 여러 언어로 합성할 때는 같은 번호를 보낸다 | 제안 |
| T9 | 같은 화자의 통역은 `sequence` 순서로 끝까지 재생한다. 서로 다른 화자의 통역은 각자의 트랙으로 동시에 송출하고 청자의 브라우저가 함께 재생한다([트랙 이름](livekit-audio.md)). 밀린 통역은 [재생 속도를 높여](../tts-playback.md#통화-중-재생-대기와-음량) 끝까지 들려준다. 준비된 말이 여럿이면 같은 화자의 순서를 지키면서 긴급한 말부터 시작한다([PP-43](../features/PP-43.md)). 긴급 지시가 앞말을 끊을지는 U15에서 정한다 | 제안 |
| T10 | 재생기는 합성 음성이 없는 번호를 기다리지 않고 넘어간다. 워커가 원음 없이 `skip`으로 알린 번호(K4), 함께 받은 원음이 없는데 TTS가 실패한 번호(T4, T5, K5), `cancel`로 버린 번호(C2)다. 다른 화자보다 먼저 재생한 번호도 넘어간다(T9) | 제안 |
| T11 | 워커는 음성을 받지 않고 출력의 `duration_ms`와 `error_code`로 결과만 확인한다. 출력은 마지막 조각을 넘긴 뒤나 실패했을 때 돌려준다. 그래야 조각을 보내던 중의 실패(T5)도 워커가 안다 | 제안 |
| T12 | `skip`이 빠질 때를 대비해 최대 대기 시간을 둔다. 재생할 음성이 준비됐는데 그보다 앞 번호의 화자를 모르는 때부터 재고, 시간이 지나면 합성 중이거나 준비된 번호 가운데 가장 작은 번호로 넘어간다. 넘어간 번호의 음성은 늦게 와도 재생하지 않는다. 값은 U8에서 정한다 | 제안 |
| T13 | 새로 들어왔거나, 재접속했거나, 통역을 켠 사람의 대기열은 새로 시작한다. 듣는 언어를 바꾼 사람은 하던 말을 시작할 때의 언어로 듣고, 다음 말부터 바뀐 언어로 듣는다 ([PR #166](https://github.com/kf-jungle/pingpong/pull/166#issuecomment-8119159775)에서 합의). 새로 시작한 대기열은 긴급하지 않은 첫 음성을 재생할 때까지 앞 번호를 기다리지 않는다. 그동안 받은 `skip`은 넘어갈 번호로 기억한다. 첫 음성보다 앞 번호의 음성은 늦게 와도 재생하지 않는다. 재접속한 사람에게는 그때까지 쌓인 음성을 재생하지 않는다 ([`ai-interface.md`](ai-interface.md) 3장) | 제안 |

입력 예시

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "sequence": 1,
  "target_lang": "en",
  "text": "Don't confirm the kill, let's move.",
  "is_urgent": false,
  "is_cancel": false,
  "voice_sample_id": "vs_123",
  "default_voice_id": "default_01"
}
```

출력 예시: 성공

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "target_lang": "en",
  "sample_rate_hz": 24000,
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 150,
  "error_code": null
}
```

출력 예시: 실패

```json
{
  "utterance_id": "u_1",
  "participant_id": "p_1",
  "target_lang": "en",
  "sample_rate_hz": null,
  "is_urgent": false,
  "is_cancel": false,
  "duration_ms": 1000,
  "error_code": "TTS_TIMEOUT"
}
```

### 4.2 `cancel`

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `utterance_id` | string | O | 버릴 발화 ID. 취소하는 말 자신의 ID가 아니다 | 추측 |

출력: 없음

규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| C1 | 영민이 최종 인식 후 번역 전에 취소 대상을 확정한 경우에만 지호가 워커에서 해당 ID로 호출한다. 중간 인식은 "취소"여도 최종 인식은 "취소하지 말고 계속 가자"일 수 있고, 이미 멈춘 음성은 되돌릴 수 없다 | 제안 |
| C2 | TTS를 이미 부른 언어는 재생 쪽(영민)이 합성과 재생 대기열에서 그 발화를 버린다. 합성이 나중에 끝나도 재생하지 않는다 | 제안 |
| C3 | 재생 중이면 멈추고 남은 조각을 버린다. 이미 들린 부분은 그대로 둔다. 취소된 지시를 끝까지 들려주지 않기 위해서다 | 제안 |
| C4 | TTS를 아직 부르지 않은 언어는 워커(지호)가 맡는다. 번역이 나중에 끝나도 TTS를 부르지 않고 `skip`을 부른다 | 제안 |
| C5 | 워커는 취소한 발화의 TTS 출력에 `error_code`가 있어도 원음으로 바꾸지 않는다 | 제안 |
| C6 | 재생 쪽은 모르는 `utterance_id`를 받으면 아무것도 하지 않는다. TTS를 부르기 전에 취소된 발화다 | 제안 |

입력 예시

```json
{ "utterance_id": "u_1" }
```

### 4.3 `skip`

같은 언어끼리 한 말처럼 합성하지 않는 발화는 늘 생긴다. 재생기는 TTS가 불리지 않은 번호가 늦는 것인지 오지 않는 것인지 알 수 없으므로 워커가 알린다.

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `sequence` | integer | O | 합성 음성이 없는 순서 번호 (T8) | 제안 |
| `target_lang` | string | O | 음성이 없는 언어. `ko`, `en`, `ja`, `zh` | 제안 |
| `snapshot` | 발화 시작 상태 | X | 말을 시작할 때 재생기의 `capture()`가 돌려준 값. 넘기면 지금이 아니라 그때의 듣는 언어와 통역 설정으로 받을 사람을 고른다. 그 뒤에 들어오거나 재접속한 사람은 번호만 넘어간다. 워커는 `original`이 없어도 항상 넘긴다. 없으면 지금 듣는 언어로 고르기 때문에, 말하는 도중에 언어를 바꾼 사람은 그 번호를 최대 대기 시간(T12)만큼 기다리고 `original`도 쓰지 않는다 | [PR #166](https://github.com/kf-jungle/pingpong/pull/166) |
| `original` | 원음 | X | 통역음 대신 그 번호의 자리에 들려줄 원음 (K5). 없으면 번호만 넘어간다 | [PR #166](https://github.com/kf-jungle/pingpong/pull/166) |

`original`의 필드

| 필드 | 타입 | 뜻 |
|---|---|---|
| `utterance_id`, `participant_id` | string | 발화 ID와 말한 사람의 ID |
| `pcm` | bytes | 원음. 합성 음성과 같은 24kHz, 모노, 16비트 PCM이다 |
| `play_before` | 초 | 이때까지 재생을 시작하지 못하면 들려주지 않는다. `time.monotonic()` 기준이고, 이미 시작한 원음은 자르지 않는다 |
| `allowed` | 함수 | 듣는 사람의 ID를 받아 원음을 들려줘도 되면 `true`를 돌려준다. 말한 사람이 방에 있는지, 팀원에게 들려주지 않는 음성 명령이 아닌지, 그 사람에게 보내도 되는지 확인한다. 대기열에 넣을 때와 재생 직전에 부른다 |
| `already_heard` | 함수 | 듣는 사람의 ID를 받아 이미 원음으로 들었으면 `true`를 돌려준다 |
| `sink` | 비동기 함수 | 듣는 사람의 ID, 요청 정보(`TtsRequest`), PCM을 차례로 받아 그 사람의 통역음 트랙에 모두 보낸 뒤 끝난다 |

출력: 없음

규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| K1 | 워커는 발화가 시작될 때 방에 있는 모든 사람의 듣는 언어를 고정하고, 번호를 매긴 뒤 그 언어마다 TTS와 `skip` 중 하나를 반드시 부른다. 말한 사람의 듣는 언어도 포함한다 | 제안 |
| K2 | TTS를 부른 번호와 언어에는 부르지 않는다. TTS 실패와 취소는 재생 쪽이 이미 안다 (T10) | 제안 |
| K3 | 재생기는 `target_lang`을 듣는 사람들의 대기열에서 그 번호를 넘어간다. 같은 값을 다시 받으면 아무것도 하지 않는다 | 제안 |
| K4 | TTS를 부르지 않기로 정해지면 바로 `skip`을 부른다. STT가 실패했거나 원문이 빈 경우, 번역이 실패한 경우(T2), TTS를 부르기 전에 취소된 경우(C4), 말한 언어와 듣는 언어가 같은 경우, 그 언어의 통역음을 들을 사람이 없는 경우(말한 사람뿐이거나 나머지가 통역을 끔), 팀원에게 들려주지 않는 음성 명령인 경우다 | 제안 |
| K5 | 인식이나 번역에 실패한 말을 워커가 원음으로 들려주기로 했으면(T6) `snapshot`과 `original`을 함께 넘긴다. 재생기는 그 번호의 차례에 원음을 재생한다. `play_before`가 지났거나, `allowed`가 `true`가 아니거나, `already_heard`가 `false`가 아닌 사람에게는 들려주지 않고 넘어간다. 말한 사람이 그사이 나갔거나 재접속했거나 AI 처리 동의를 거뒀으면 아무에게도 들려주지 않는다. 합성에 실패할 때 쓸 원음은 `skip`이 아니라 합성을 부르는 재생기의 `submit`에 `snapshot`과 함께 미리 넘긴다(K2) | 지호와 영민이 [PR #166](https://github.com/kf-jungle/pingpong/pull/166#issuecomment-8119159775)에서 합의 |

입력 예시

```json
{ "sequence": 2, "target_lang": "ko" }
```

## 5. Redis 방 상태에 더하는 필드

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `participants[].default_voice_id` | string | O | 참여자의 기본 음성 ID | 제안 |

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| S1 | API 서버만 쓰고 워커는 읽기만 한다 | 명세 |
| S2 | 워커는 이 값을 바꾸거나 만들지 않고 TTS 입력의 `default_voice_id`로 넘긴다 | 제안 |
| S3 | API 서버가 입장 처리 때 참여자 번호로 값을 정해 저장한다 ([PR #135](https://github.com/kf-jungle/pingpong/pull/135)의 V1~V3) | 제안 |

`participants[]` 항목의 일부

```json
{
  "participant_id": "p_1",
  "voice_clone_on": true,
  "voice_sample_id": "vs_123",
  "default_voice_id": "default_01"
}
```

## 6. 입장 함수

같은 서버 안에서 부르는 Java 함수라 JSON을 전송하지 않는다. JSON 예시는 Mock 데이터와 테스트에 쓴다. Java 코드에서는 `roomId`처럼 `camelCase`로 쓴다.

이 장의 함수 이름, 필드, 타입, 값의 근거는 따로 적지 않으면 모두 추측이다.

공통 규칙

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R1 | LiveKit 방 이름은 `room_id`, 참여자 `identity`는 `participant_id`와 같다 | 명세 |
| R2 | 방 생성과 입장 API의 응답에는 `room_id`, `participant_id`, `room_token`, `livekit_token`이 들어 있다 | 명세 |

### 6.1 `currentUser`

입력: 현재 HTTP 요청

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `type` | string | O | `MEMBER`(회원), `GUEST`(게스트) |
| `user_id` | string 또는 null | O | 회원 ID. 게스트면 `null` |
| `guest_id` | string 또는 null | O | 게스트 ID. 회원이면 `null` |

| 번호 | 규칙 |
|---|---|
| R3 | 참여자를 저장하기 전에 부른다. 게스트가 처음 부르면 세션이 생기므로 초대 코드와 입력을 확인한 뒤에 부른다 |
| R4 | `user_id`와 `guest_id` 중 하나만 값이 있다 |

출력 예시: 회원

```json
{ "type": "MEMBER", "user_id": "u_2", "guest_id": null }
```

출력 예시: 게스트

```json
{ "type": "GUEST", "user_id": null, "guest_id": "g_1" }
```

### 6.2 `issueTokens`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 저장한 참여자 ID |

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_token` | string | O | 방 안 API 인증 토큰. `Authorization: Bearer`로 보낸다 |
| `livekit_token` | string | O | LiveKit 접속 토큰 |

| 번호 | 규칙 |
|---|---|
| R5 | 참여자를 저장한 뒤에 부른다 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

출력 예시

```json
{ "room_token": "<room_token>", "livekit_token": "<livekit_token>" }
```

### 6.3 `isActive`

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 확인할 참여자 ID |

출력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `active` | boolean | O | 아직 방에 있는 참여자면 `true` (R15). 퇴장했거나 내보낸 사람이면 `false` |

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R6 | `RoomTokenService.find`가 `room_token`을 확인한 다음 부른다. `false`면 `room_token`이 유효하지 않을 때와 똑같이 처리한다. 그래서 REST 요청, WebSocket 연결, LiveKit 토큰 재발급에 모두 적용된다. DB에 퇴장을 저장한 뒤 `disconnect`(R20)가 `room_token`을 지우지 못하면 `room_token`이 최대 24시간 유효하게 남는데, 이때도 나간 사람을 막기 위해서다 | 제안 |
| R15 | 참여자를 저장한 때부터 퇴장이 확정될 때까지 `true`다. LiveKit에 연결하기 전과, 연결이 끊겨 재접속을 기다리는 동안(U1)에도 `true`다. `false`면 토큰을 다시 받지 못해 돌아올 수 없다 | 제안 |
| R16 | 영민이 이 함수를 제공하면 지호가 `find`에 더한다. `joinRoom`이 `RoomTokenService`를 부르므로(R18), 두 클래스가 서로를 필요로 하지 않도록 `isActive`는 `joinRoom`과 다른 클래스에 둔다. 그 전까지 [PR #141](https://github.com/kf-jungle/pingpong/pull/141)의 `find`는 `room_token`만 확인한다 | 제안 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

출력 예시

```json
{ "active": true }
```

### 6.4 `onDisconnected`

`RoomPresenceScanner.onDisconnected(RoomParticipant)`을 부른다. 퇴장을 바로 저장하지 않고 연결 상태를 다시 확인하라고 알리기만 한다. 퇴장 시점은 [복귀 규칙](p0/room-friend-dm-file.md#임시방-복귀)을 따른다.

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 연결이 끊긴 참여자 ID |

출력은 없다.

| 번호 | 규칙 |
|---|---|
| R7 | 이미 나간 사람이면 아무것도 바꾸지 않는다 |
| R8 | 웹훅의 서명은 부르기 전에 지호 쪽에서 확인한다. 같은 웹훅이 여러 번 와도 재접속 기한이 밀리지 않으므로 중복은 거르지 않는다 |
| R9 | 통역 워커의 입장·퇴장은 지호 쪽에서 거르고 넘기지 않는다 |
| R10 | 퇴장 API와 웹훅이 함께 와도 인원은 한 번만 바뀐다 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

### 6.5 `disconnect`

`CallConnectionService.disconnect(roomId, participantId)`를 부른다.

입력

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 방 ID |
| `participant_id` | string | O | 연결을 끊을 참여자 ID |

출력: 없음

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R11 | 그 참여자의 `room_token`을 먼저 무효로 한 다음 LiveKit 연결을 끊는다. 순서가 반대면 그 사이에 새 LiveKit 토큰을 받아 다시 들어올 수 있다 | 제안 |
| R12 | 퇴장, 내보내기, 연결이 끊긴 사람을 퇴장으로 확정할 때 부르고, 잠깐 끊겼을 때는 부르지 않는다. DB에 퇴장을 커밋한 뒤에 부른다. 커밋 전에 부르면 되돌렸을 때 방에 남은 사람의 연결만 끊긴다 | 제안 |
| R20 | `room_token`이 무효가 되면 바로 돌아오고, LiveKit 연결은 뒤에서 끊는다. Redis나 LiveKit이 멈춰 실패해도 예외를 내지 않고, 간격을 1초부터 두 배씩 늘려 6번 다시 시도한다. 그래도 안 되면 오류 로그를 남긴다. `room_token`을 한 번 지운 뒤에는 LiveKit 연결 끊기만 다시 시도하므로, 그 뒤에 Redis가 멈춰도 연결은 끊는다. 한 번도 지우지 못한 채 Redis가 계속 멈춰 있으면 LiveKit 연결도 끊지 못한다. 다시 시도하는 중에 API 서버가 꺼지면 남은 시도는 사라진다. 이미 나간 사람이면 성공으로 본다. 같은 사람으로 여러 번 불러도 된다 | 제안 |
| R21 | 나간 사람이 가지고 있던 LiveKit 토큰은 발급한 지 10분까지 유효하다. LiveKit 서버 설정에 `token_revocation.enabled: true`가 있어야 그 토큰으로 다시 들어오지 못한다. LiveKit은 통화 중에도 토큰을 새로 주고, 함께 보낸 시각보다 앞선 초에 갱신된 토큰만 막는다. 그래서 `disconnect`는 끊는 시각보다 10초 뒤를 보내, 끊는 사이에 갱신된 토큰까지 막는다 | 제안 |

입력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

### 6.6 `room_token`으로 참여자 찾기

방에 들어간 뒤의 요청에서 보낸 사람을 확인한다. [PR #141](https://github.com/kf-jungle/pingpong/pull/141)의 토큰 조회와 현재 소켓 인증 흐름을 구분한다.

입력

| 요청 | 참여자를 찾는 방법 |
|---|---|
| REST `/api/v1/rooms/{room_id}/**` (`/api/v1/rooms/draft` 제외) | 컨트롤러 메서드에서 `@AuthenticationPrincipal RoomParticipant`로 받는다 |
| WebSocket `/ws/rooms/{room_id}` | [첫 인증 메시지](websocket-auth.md)의 `data.room_token`으로 `RoomTokenService.find(token)`을 부른다. 방 ID가 일치하면 `RoomParticipation.isActive`로 재실을 확인한다 |

현재 [토큰 조회](../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java)는 `Optional<RoomParticipant>`를 반환한다. 토큰이 유효하지 않으면 비어 있다. [방 소켓](../../backend/src/main/java/com/pingpong/api/websocket/RoomWebSocketHandler.java)은 조회와 별도로 재실을 확인한다. R16의 함수 통합은 제안이다.

| 필드 | 타입 | 필수 | 뜻 |
|---|---|:-:|---|
| `room_id` | string | O | 토큰을 발급한 방 ID |
| `participant_id` | string | O | 토큰을 발급받은 참여자 ID |

| 번호 | 규칙 |
|---|---|
| R13 | REST는 `room_token`이 유효하고 토큰의 방이 주소의 `room_id`와 같은지 인증 단계에서 확인한다. 컨트롤러는 다시 비교하지 않는다 |
| R14 | `find`는 방을 비교하지 않는다. WebSocket 연결을 처리하는 쪽이 `roomId`를 주소의 방과 비교하고, 다르거나 `find`의 결과가 비어 있으면 연결을 닫는다. 확인이 끝나기 전에는 아무것도 보내지 않는다 |

출력 예시

```json
{ "room_id": "r_7", "participant_id": "p_1" }
```

### 6.7 `joinRoom`

참여자 테이블은 영민만 바꾼다. 지호의 1:1 통화와 상철의 음성 채널도 참여자를 만들어야 하므로 모든 입장 API가 이 함수를 함께 쓴다.

입력

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `room_id` | string | O | 들어갈 방 ID | 제안 |
| `user` | object | O | `currentUser`의 출력 | 제안 |
| `nickname` | string 또는 null | O | 방에서 쓸 닉네임. 요청에 `nickname`이 없는 1:1 통화와 음성 채널은 `null`이고, 이때 회원의 프로필 닉네임을 쓴다 | 제안 |
| `request` | object | O | 입장 API가 함께 쓰는 요청 `JoinRoomRequest`. `speak_lang`, `listen_lang`, `consents`, `voice_sample_id` | 명세 |

출력: 입장 API가 함께 쓰는 응답 `JoinRoomResponse`

| 필드 | 타입 | 필수 | 뜻 | 근거 |
|---|---|:-:|---|:-:|
| `room_id` | string | O | 방 ID | 명세 |
| `participant_id` | string | O | 이 방에서 쓰는 참여자 ID | 명세 |
| `room_token` | string | O | `issueTokens`의 출력 | 명세 |
| `livekit_token` | string | O | `issueTokens`의 출력 | 명세 |

| 번호 | 규칙 | 근거 |
|---|---|:-:|
| R17 | 부르는 쪽은 방을 찾거나 만들고, 그 API에만 있는 조건을 먼저 확인한다. 초대 코드(영민), DM 참여자와 통화 수신자(지호), 서버 멤버(상철)다 | 제안 |
| R18 | 이 함수는 정원, 재입장 제한, 동의를 확인한다. `voice_sample: false`이면 샘플 ID를 무시하고 기본 음성을 사용한다. 동의한 경우에만 전달된 샘플을 확인한다. 이후 참여자와 방 상태(S3 포함)를 저장한 다음 `issueTokens`를 부른다. `issueTokens`가 성공한 뒤에 이름이 같은 알림 두 개를 보낸다. 워커에는 Redis Pub/Sub `participant.joined`([`ai-interface.md`](ai-interface.md) 4장), 방 전체에는 WebSocket `participant.joined`([`websocket.md`](websocket.md) 2장)다. 먼저 보내면 토큰 발급이 실패했을 때 워커와 화면에 없는 사람이 남는다. 음성 채널의 `voice.updated`와 통화의 `call.accepted`는 부르는 쪽이 보낸다 | 제안 |
| R19 | 확인이나 토큰 발급에 실패하면 이 요청에서 만든 것을 남기지 않는다. 참여자와 방 상태는 `joinRoom`이, 방은 방을 만든 쪽(R17)이 지운다. 그사이 다른 사람이 같은 방에 들어왔을 수 있으므로 방은 남은 참여자가 없을 때만 지우고, 확인과 삭제를 한 번에 처리한다. Redis의 방 상태는 DB를 되돌려도 남으므로 따로 지운다. 확인에 실패했을 때의 오류 코드는 API 명세의 `ROOM_FULL`, `FORBIDDEN`, `CONSENT_REQUIRED`, `VOICE_SAMPLE_INVALID`를 쓴다. 예외의 형식은 U5에서 정한다 | 제안 |

입력 예시: 1:1 통화 수락

```json
{
  "room_id": "r_7",
  "user": { "type": "MEMBER", "user_id": "u_2", "guest_id": null },
  "nickname": null,
  "request": {
    "speak_lang": "en",
    "listen_lang": "en",
    "consents": {
      "ai_processing": true,
      "voice_sample": true,
      "transcript": true
    },
    "voice_sample_id": "vs_456"
  }
}
```

출력 예시

```json
{
  "room_id": "r_7",
  "participant_id": "p_2",
  "room_token": "<room_token>",
  "livekit_token": "<livekit_token>"
}
```

## 7. 다른 문서와 맞아야 하는 조건

| 번호 | 조건 | 기준 문서 |
|---|---|---|
| X1 | TTS 입력은 번역 출력에서 `duration_ms`와 `error_code`를 빼고 `sequence`, `voice_sample_id`, `default_voice_id`를 더한 것과 같다 | [`stt-translation.md`](stt-translation.md) 2장 |
| X2 | T1은 결정 4번, C1~C4는 결정 5번, T2와 T6은 결정 6번과 맞는다 | [`stt-translation.md`](stt-translation.md) 3장 |
| X3 | TTS 입력의 `voice_sample_id`는 방 상태의 `participants[].voice_sample_id`에서 온다. `voice_clone_on`이 `false`면 워커가 `null`로 바꿔 보낸다 | [`ai-interface.md`](ai-interface.md) 4장 |
| X4 | `participants[].default_voice_id`를 더해도 방 상태의 기존 필드는 이름과 뜻이 바뀌지 않는다 | [`ai-interface.md`](ai-interface.md) 4장 |
| X5 | 입장 API 5개(방 생성, 초대 입장, 음성 채널 입장, 1:1 통화 발신과 수락)는 `currentUser`와 `joinRoom`으로, 퇴장과 내보내기 API는 6.6절의 참여자 확인과 `disconnect`로 만들 수 있다. 1:1 통화와 음성 채널의 방을 만드는 함수는 아직 없다 (U12) | [`rest.md`](rest.md) 13장 "입장", [`p0/room-friend-dm-file.md`](p0/room-friend-dm-file.md) |
| X6 | LiveKit 웹훅 요청의 값으로 `onDisconnected`의 입력을 모두 채울 수 있다 | [`p0/auth-profile-call.md`](p0/auth-profile-call.md) |
| X7 | 퇴장했거나 내보낸 사람의 요청은 6.6절에 따라 401 `ROOM_TOKEN_INVALID`가 된다. 화면은 로그인 화면이 아니라 초대 코드 재입장으로 안내한다 | [`p0/room-friend-dm-file.md`](p0/room-friend-dm-file.md), [`p0/auth-profile-call.md`](p0/auth-profile-call.md), [`p0/README.md`](p0/README.md), [`overview.md`](overview.md) 5장 |
| X8 | T8은 팀 노션 "실시간 음성 통역 AI 상세 아키텍처" 08항과 다르다. 08항은 발화 시작 순번을 매기고, 우선순위가 같으면 먼저 말한 순서를 지킨다고 적었다. 기능 목록은 순서를 지킨다고만 적어 어느 쪽인지 정하지 않았다. 영민, 소희와 합의한 뒤 한쪽을 고쳐야 한다 | 팀 노션 "실시간 음성 통역 AI 상세 아키텍처" 08항, "전체 기능 목록"의 "재생 순서 관리" |

## 8. 미정

U1과 U17은 임시방에서 아래와 같이 구현했다. 다른 방 유형은 별도로 정한다.

| 번호 | 항목 | 지금의 안 | 정하는 시점 |
|---|---|---|---|
| U1 | 연결이 끊긴 뒤 퇴장으로 보는 시간 | 현재 방 소켓과 LiveKit 통화가 모두 끊긴 뒤 기본 60초간 자리를 유지하고 만료 후 두 연결을 재확인한다. 조회 실패는 퇴장으로 확정하지 않는다. | 임시방 구현, 다른 방은 미정 |
| U2 | TTS의 제한 시간 | 복제 합성과 T3의 재합성이 [발화 마감](../agreements/fields.md#v16)을 함께 쓴다. | 실제 모델의 지연을 측정한 뒤 |
| U4 | TTS 합성 함수의 이름과 Python 타입 | [V10·V11](../agreements/fields.md#v10)의 `VoiceClones.synthesize` 인수와 반환값을 따른다. | 현재 구현 기준. [음색 선택·대체 함수](../agreements/fields.md#plan) 분리는 제안 |
| U5 | 입장 함수의 실패 | [임시방](../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java)은 입력·동의·정원 위반 시 `ApiException`에 오류 코드를 담는다. [공개 오류 형식](p0/README.md#12-실패-응답)으로 변환한다. | 다른 방의 `joinRoom`은 제안 |
| U6 | 품질 기록의 `stage_ms.tts`가 TTS 출력의 `duration_ms`와 같은 값인지 | `stage_ms.tts`는 합성을 맡긴 때부터 재생할 만큼 모일 때까지다 ([`ai-interface.md`](ai-interface.md) 5장) | `duration_ms`를 쓰지 않고 [진단 로그의 시각](../../infra/monitoring/log-schema.md#측정-범위)으로 계산 |
| U8 | 최대 대기 시간(T12) | 값은 환경 변수로 둔다 | 실제 모델의 지연을 측정한 뒤 |
| U12 | 1:1 통화와 음성 채널의 방을 만드는 함수 | 영민이 만들고 지호와 상철이 부른다. 1:1 통화는 DM 대화방 ID를 받아 정원 2명의 방을 만들고 `room_id`를 돌려준다. 방 상태의 필수 필드 `game`에 넣을 값과, 통화를 수락할 때 `room_id`로 DM 대화방을 찾는 방법도 정해야 한다 (추측) | 1:1 통화는 12/28 구현 전 |
| U13 | 에이전트의 답변을 요청한 사람에게만 재생하는 방법 | 재생기를 거치지 않는다. 워커가 합성해 [`agent:{participant_id}` 트랙](livekit-audio.md)으로 바로 보내며 `sequence`를 매기지 않는다. 번호를 늦게 매기는 것(T8)은 [영민이 동의](https://github.com/kf-jungle/pingpong/pull/293#issuecomment-8306746560)했다 | PP-36에서 구현 |
| U15 | 긴급한 말이 왔을 때 재생 중인 일반 말을 끊는지 | 재생 중인 말은 끊지 않고, 끝나면 바로 긴급한 말을 재생한다 | [PP-43](../features/PP-43.md)에서 임시 처리대로 구현함, 확정 전 |
| U16 | 앞 번호를 기다리지 않고 넘어가 재생하지 못한 음성(T12, T13)을 워커에 알리는 방법 | 재생기가 건너뛴 사람과 번호를 로그로 남기고, 원음으로는 바꾸지 않는다 (추측). 합성은 성공했으므로 워커는 정상으로 본다(T11). 출력의 `error_code`는 목표 언어마다 하나라서 한 사람만 놓친 경우를 나타낼 수 없다 | U8의 값을 정할 때 |
| U17 | 아직 방에 있는 것으로 보는 사람(R15)이 `joinRoom`을 다시 부를 때 | 일반 입장과 기존 참여 복귀를 분리한다. 같은 세션의 기존 참여자는 [R136·R137](p0/room-friend-dm-file.md#임시방-복귀)로 같은 참여자 ID와 번호를 유지한다. | 임시방 구현, 다른 방은 미정 |

U3은 [`tts-voice.md`](tts-voice.md)의 V1, U7은 T7과 T11, U9는 T3과 U2, U10은 S3, U11은 R6, U14는 R20으로 옮겼다.
