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

방마다 [재생기](../ai-worker/interpretation/voice_playback.py)를 하나 만든다. 아래 함수와 방별 권한을 확인하는 `clones` 객체는 PP-17과 PP-22에서 제공한다. 이 브랜치에는 두 모듈을 복사하지 않았다.

```python
from interpretation.playout import LiveKitOutput
from interpretation.voice_playback import create_voice_playback

player = create_voice_playback(
    snapshot,
    LiveKitOutput(sources),
    clones=clones,
    synthesize_default=synthesize_default,
    fetch_wav=fetch_wav,
    default_voice_id_for_number=default_voice_id_for_number,
    timeout_ms=timeout_ms,
    max_wait_ms=max_wait_ms,
    on_synthesized=record_synthesis,
)
result = await player.submit(translation, snapshot, sequence=sequence, original=original)
```

1. 동의한 화자의 발화 시작 시점 방 상태와 언어별 확정 번역을 넘긴다. 방의 기본 목소리 ID가 없으면 참여자 번호로 배정한다. 복제 준비 조회와 합성에 하나의 제한 시간을 쓴다. 복제 실패 시 기본음으로 한 번 대체하는 책임은 합성기에 있다.
2. 청자마다 24kHz 모노 트랙을 만들고 해당 청자만 구독하게 제한한다. 새 세션은 이전 트랙을 재사용하지 않는다. 재접속한 ID는 `update`의 `reconnected`에 넣는다. 설정 변경 시 다음 발화 번호를 넘기고 퇴장·동의 철회는 즉시 반영한다. 종료 시 `close` 후 트랙을 닫는다.
3. 워커가 순번과 대기 상한을 정한다. 언어별로 합성이 없으면 `skip`을 호출한다. 이미 넘어간 순번은 뒤늦게 재생하지 않는다. 긴급 지시 분류와 우선순위 정책은 PP-43에서 다룬다.
4. 실패한 문장의 원음을 보내려면 워커가 [OriginalAudio](../ai-worker/interpretation/playback.py)에 같은 발화와 화자의 PCM16 모노 24kHz 음성, 청자별 권한과 청취 여부 조회 함수, 송출 함수, `monotonic()` 기준 마감 시각(초)을 담는다. 합성 실패 시와 송출 직전에 모두 허용되고 아직 듣지 않은 청자에게만 같은 순번에서 한 번 보낸다. 마감은 재생 시작에 적용한다. 확인할 수 없거나 마감이 지났으면 건너뛴다.
5. 원음을 보냈어도 워커는 `TTS_FAILED` 또는 `TTS_TIMEOUT`을 받는다. 원음을 위임했다면 워커에서 다시 보내지 않는다. `None`은 합성 대상이 없거나 취소·중복된 경우다. `drain`은 대기 중인 송출을 기다리고 송출 오류를 알린다.

## 첫 재생 보고와 통합 확인

[PlaybackReport](../ai-worker/interpretation/playback_report.py)는 한 방에서 발화 ID와 목표 언어별로 만든다. 합성 종료는 `on_synthesized`에서 기록한다. 청자 기기에서 첫 재생을 확인하면 `device_result`에 첫 출력 시각을 넘긴다. 미재생이 확인된 경우만 `played_at=None`을 넘긴다. 보고가 없으면 미확인으로 두고 지연 통계에서 뺀다.

브라우저 시험은 미리 아는 시험 문장만 식별한다. 실제 통화에서 [기기 보고](api/websocket.md#5-재생-시각-보고-및-미결정-사항)를 발화 ID에 연결하는 방식과 시계 보정은 별도 협의가 필요하다. 두 PC에서 등록 음색과 기본음, 해제와 실패 후 전환, 원음 중복 여부와 사용자 음량 복원, 기기별 재생 순서와 보고 누락을 대조한다.
