# 통역음 합성과 청자별 재생 (PP-19)

## 로컬에서 확인하기

저장소 루트에서 실행한다. 자동 검사는 마이크, GPU, 모델 키 없이 동작한다.

```sh
(cd ai-worker && uv sync --locked --python 3.12 && uv run --frozen pytest)
```

아래 음성 시험은 macOS의 Samantha와 Yuna, Docker Desktop, 비어 있는 7880~7882 포트가 필요하다. 저장소의 예시 방과 번역 결과, 로컬 개발용 `.env.example`을 사용한다. 기기 출력 시험에서는 스피커로 영어 한 문장이 나온다.

```sh
(cd frontend && npm ci && ./node_modules/.bin/playwright install --only-shell chromium)
docker compose -p pp19-local-check up -d --no-deps livekit
(cd ai-worker && uv run --frozen python -m scripts.check_playback)
(cd ai-worker && uv run --frozen python -m scripts.check_browser_playback)
(cd ai-worker && uv run --frozen python -m scripts.check_browser_playback --fallback)
docker compose -p pp19-local-check down
```

- 기기 출력 시험은 LiveKit에서 문장 전체를 받은 뒤 송신 음성과 대조하고 재생한다. 장치가 제공한 첫 유효 샘플의 출력 예정 시각을 기록한다. 실시간 통역 지연을 재는 용도로 쓰지 않는다.
- 브라우저 시험은 2번을 먼저 합성한 뒤 1번을 합성한다. Chromium이 청자 트랙을 1번, 2번 순서로 출력했는지 확인한다. `--fallback`은 1번의 합성을 실패시키고 마이크 원음 대신 한국어 합성 예시를 보낸다. 이때만 시험용 원음 마감을 2초로 설정한다.
- 브라우저 시험에서 두 문장의 20ms 단위 음량 변화를 Web Audio 출력과 대조하고 장치 시계로 첫 출력 시각을 추정한다. 무음과 구분하기 어려운 구간, 비슷한 후보가 여러 개인 경우는 실패로 처리한다. 상관계수 기준은 이 예시에서 브라우저 0.80, 기기 0.85다. 사람이 들은 시각이나 음색의 유사도는 별도로 확인한다.
- [PP-17](https://github.com/kf-jungle/pingpong/pull/160)과 [PP-22](https://github.com/kf-jungle/pingpong/pull/165) 모듈이 있는 환경에서는 로컬 MLX Audio 서버(127.0.0.1, 포트 18717)를 시작하고 브라우저 시험에 `--model <Qwen3-TTS-CustomVoice의 로컬 경로>`를 붙여 기본음을 확인할 수 있다. 이 옵션은 사용자 녹음을 사용하지 않는다.

## 통화 워커에 연결하기

방마다 [재생기](../ai-worker/interpretation/voice_playback.py)를 하나 만든다. PP-17에서 기본음 배정과 WAV 검증을, PP-22에서 방별 복제 권한 확인과 합성을 맡는다. 기본음 모델 호출 함수 `fetch_wav`는 외부에서 받아 연결한다. 현재 PP-17의 호출부는 번역문, 음색, 언어를 전달하고 WAV 바이트를 기다린다. PP-22와 연결할 때는 아래 예시의 `fetch_wav`에 `speech.fetch_wav`를 넘긴다. 브라우저 검사 스크립트 안의 로컬 모델 호출은 시험 전용이다.

```python
from interpretation.playout import LiveKitOutput
from interpretation.voice_playback import create_voice_playback

player = create_voice_playback(
    snapshot,
    LiveKitOutput(sources),
    clones=clones,
    synthesize_default=synthesize_default,
    fetch_wav=fetch_wav,
    stream_pcm=stream_pcm,
    default_voice_id_for_number=default_voice_id_for_number,
    timeout_ms=timeout_ms,
    max_wait_ms=max_wait_ms,
    on_synthesized=record_synthesis,
)

# 발화가 시작될 때 한 번 저장한다. 순번은 말이 끝날 때, 답할 차례의 말은 통역할 글을 정한 뒤에 정해진다.
start = player.capture(snapshot)

# 목표 언어마다 한 경로만 선택한다. 원음을 보낼 수 없으면 original은 None이다.
if recognition_failed or translation_failed:
    player.skip(sequence, target_lang, snapshot=start, original=original)
else:
    result = await player.submit(translation, start, sequence=sequence, original=original)
```

1. 발화가 시작될 때 화자와 청자의 세션, 수신 언어, 통역 설정을 함께 저장한다. 도중에 언어가 바뀌어도 이번 발화는 시작 언어로 전달한다. 방 상태만 넘기는 예전 호출은 버전과 순번이 같은 재접속을 구별할 수 없으므로 통화 워커는 반드시 `capture` 결과를 넘긴다. 방의 기본 목소리 ID가 없으면 참여자 번호로 배정한다. 복제 준비 조회와 합성에 하나의 제한 시간을 쓴다. 복제 실패 시 기본음 대체는 합성기가 맡는다. 복제 설정이 합성 전이나 도중에 꺼지면 남은 시간 안에서 기본음으로 전환한다. 복제음이 완성된 뒤 설정을 끄면 아직 듣지 않은 청자에게만 같은 순번으로 기본음을 보낸다. 이때 발화와 목표 언어별로 합성 제한 시간을 새로 적용해 한 번만 합성한다. 재생 중인 복제음은 중단하고 같은 문장을 반복하지 않는다. 이미 준비한 기본음과 허용된 대체 원음은 유지한다.
2. 청자와 화자의 조합마다 24kHz 모노 트랙을 만들고 해당 청자만 구독하게 제한한다. 새 세션은 이전 트랙을 재사용하지 않는다. 재접속한 ID는 `update`의 `reconnected`에 넣는다. 재접속자의 수신 대기열만 비운다. 다른 청자는 화자가 방에 남아 있고 동의가 유효하면 이미 완성된 합성음을 계속 듣는다. 화자 이전 세션의 원음과 진행 중이던 합성은 취소한다. 설정 변경 시 다음 발화 번호를 넘기고 퇴장·동의 철회는 즉시 반영한다. 종료 시 `close` 후 트랙을 닫는다.
3. 워커는 아직 화자를 모르는 누락 번호에만 `max_wait_ms`를 적용한다. 언어별로 합성이 없으면 `skip`에 시작 상태를 함께 넘긴다. 인식·번역 실패 시 명시적으로 허용된 원음만 넘긴다. 비공개 명령이 든 말과 질문에 답할 차례의 말에는 원음을 넘기지 않는다. 답이 아니라고 확인된 말은 일반 대화처럼 넘긴다. 시작 상태가 없는 `skip`은 원음을 보내지 않는다. 이미 넘어간 순번은 뒤늦게 재생하지 않는다.
4. 실패한 문장의 원음을 보내려면 워커가 [OriginalAudio](../ai-worker/interpretation/playback.py)에 같은 발화와 화자의 PCM16 모노 24kHz 음성, 청자별 권한과 청취 여부 조회 함수, 송출 함수, `monotonic()` 기준 마감 시각(초)을 담는다. PP-22와 연결할 때는 발화가 시작될 때 `clones.guard_original(participant_id, allowed)`로 감싼 함수를 `OriginalAudio.allowed`에 넘겨 권한 거부 뒤 이전 원음이 다시 재생되지 않도록 한다. 대기열에 넣을 때와 송출 직전에 모두 허용되고 아직 듣지 않은 청자에게만 같은 순번에서 한 번 보낸다. 대기 중인 복제음을 기본음으로 바꾸다 실패한 경우에도 처음 받은 원음과 마감 시각을 그대로 쓴다. 마감은 재생 시작에 적용한다. 확인할 수 없거나 마감이 지났으면 건너뛴다.
5. 최초 합성에 실패하면 원음을 보냈어도 워커는 `submit`의 반환값으로 `TTS_FAILED` 또는 `TTS_TIMEOUT`을 받는다. 원음을 위임했다면 워커에서 다시 보내지 않는다. `None`은 합성 대상이 없거나 취소·중복된 경우다. 원음만 전달한 `skip`은 합성 완료로 집계하지 않는다. `drain`은 재접속으로 정리된 청자를 제외하고 기본음 재합성과 남은 송출을 기다리며 송출 오류를 알린다.

## 긴 문장을 앞부분부터 재생하기

- 통화 워커는 합성이 끝나기를 기다리지 않는다. 음성이 1초 분량 모이면 재생을 시작하고 나머지는 재생하면서 받는다. 합성 서버의 첫 조각은 0.1초도 되지 않아 바로 재생하면 끊긴다.
- 말끝 뒤 3초 제한과 `timeout_ms`는 **재생을 시작할 때까지** 적용한다. 시작한 뒤에는 받은 소리를 다 들려주고도 2초 동안 뒷부분이 오지 않을 때만 `TTS_TIMEOUT`으로 끝낸다.
- 재생 도중에 합성이 실패하면 통역음을 멈추고 그 문장의 원음을 처음부터 들려준다. 앞부분은 두 번 들리지만 내용은 빠지지 않는다. 원음의 권한과 청취 여부는 다시 확인하고, 방금까지 듣던 말이므로 원음 마감은 적용하지 않는다. 취소·퇴장·재접속·복제 철회로 멈춘 문장은 원음을 보내지 않는다.
- `on_synthesized`는 재생을 시작할 때 성공을 알린다. 그 뒤에 실패하면 같은 발화로 실패를 한 번 더 알린다. `duration_ms`는 재생을 시작할 만큼 모일 때까지의 시간이다. `submit`은 합성이 모두 끝난 뒤 반환된다.
- 송출 함수는 완성된 음성을 `bytes`로, 합성 중인 음성을 `SpeechStream`으로 받는다.
- 기본음의 음량 배율은 앞 1초로 정하고 문장 끝까지 유지한다. 배속은 합성이 끝난 문장에만 적용한다.
- `stream_pcm`을 넘기지 않으면 `fetch_wav`로 완성된 WAV를 받은 뒤 재생한다.

## 통화 중 재생 대기와 음량

- 다른 화자의 통역은 같은 청자에게 동시에 들려준다. 화자가 확인되면 먼저 말한 사람이 합성이나 재생을 마칠 때까지 기다릴 필요가 없다. 화자마다 트랙이 따로 있으므로 워커는 음성을 합치지 않고 보내며, 청자의 브라우저가 함께 재생한다. LiveKit 송출 버퍼는 60ms로 둔다.
- 같은 화자의 통역은 발화 순서를 지킨다. 합성된 통역은 오래 기다렸다는 이유로 생략하지 않는다. 재생 전에 3초 이상 기다렸거나, 이번 문장이 3초 이상이고 다음 문장도 준비됐으면 1.35배속으로 보낸다. 그 외에는 뒤에 같은 화자의 말이 있고 0.5초 이상 기다렸을 때만 1.15배속으로 보낸다. 음높이는 유지하며 긴급·취소 표시가 있는 발화와 대체 원음은 원래 속도로 보낸다.
- 한 사람이 재생 속도보다 빠르게 계속 말하면 대기가 길어질 수 있다. 대체 원음의 권한과 마감, 취소·퇴장·재접속 시 정리 기준은 그대로 적용한다.
- 통역을 켠 방에서 통화에 연결하면 **통역 음량**을 0~200%로 조절할 수 있다. 처음에는 100%이며 같은 방에서 통화에 다시 연결할 때 유지한다. 모든 화자의 통역과 실패 시 워커가 대신 보내는 원음에 함께 적용하고, 상대 마이크의 실시간 원음에는 적용하지 않는다.
- 팀원마다 정한 음량(0~200%)과 음소거는 그 사람의 실시간 원음과 통역음에 모두 적용한다. 통역음을 들을 때 원음은 기본으로 끄며, 말하는 언어별로 함께 들을 비율(0~100%)을 정할 수 있다. 모두 듣는 사람의 기기에만 적용하고 새로고침하면 기본값으로 돌아간다([PP-35](features/PP-35.md)).

## 첫 재생 보고와 통합 확인

[PlaybackReport](../ai-worker/interpretation/playback_report.py)는 한 방에서 발화 ID와 목표 언어별로 만든다. 최초 합성 종료는 `on_synthesized`에서 기록한다. `submit`이 반환된 뒤 대기 중인 복제음을 기본음으로 다시 합성하면 성공은 중복 보고하지 않고 실패만 같은 콜백으로 알린다. `drain`은 이 합성 실패를 예외로 던지지 않는다. `PlaybackReport`는 처음 받은 합성 결과만 보관하므로 워커는 콜백에서 재합성 오류를 별도로 기록한다. 이미 복제음을 들은 청자의 성공 기록은 바꾸지 않는다. 청자 기기에서 첫 재생을 확인하면 `device_result`에 첫 출력 시각을 넘긴다. 미재생이 확인된 경우만 `played_at=None`을 넘긴다. 보고가 없으면 미확인으로 두고 지연 통계에서 뺀다.

브라우저 시험은 미리 아는 시험 문장만 식별한다. 실제 통화에서 [기기 보고](api/websocket.md#5-재생-시각-보고-및-미결정-사항)를 발화 ID에 연결하는 방식과 시계 보정은 별도 협의가 필요하다. 두 PC에서 등록 음색과 기본음, 해제와 실패 후 전환, 원음 중복 여부와 사용자 음량 복원, 기기별 재생 순서와 보고 누락을 대조한다.
