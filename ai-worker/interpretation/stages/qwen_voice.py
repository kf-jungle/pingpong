"""PP-17 기본 목소리를 Qwen3-TTS CustomVoice 음색과 연결한다."""

import asyncio
import time
from collections.abc import AsyncIterator, Callable
from contextlib import aclosing

import numpy as np

from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.stages.voice import DEFAULT_VOICE_POOL

SAMPLE_RATE_HZ = 24_000
SPEAKERS = dict(zip(DEFAULT_VOICE_POOL, ("ryan", "vivian", "aiden", "serena"), strict=True))
LANGUAGES = {"ko": "korean", "en": "english", "ja": "japanese", "zh": "chinese"}
# 평균 크기를 -20 dBFS로 맞추는 배율. 조각마다 재면 말 중간에 크기가 달라지고, 다 만든 뒤 재면
# 늦어지므로 음색마다 미리 정한다. scripts/check_default_voices.py가 권장값을 출력한다.
GAINS = dict(zip(DEFAULT_VOICE_POOL, (1.0, 1.0, 1.0, 1.0), strict=True))
_PEAK = round(32768 * 0.95)

type StreamPcm = Callable[[str, str, str], AsyncIterator[bytes]]


def _amplify(pcm: bytes, gain: float) -> bytes:
    samples = np.rint(np.frombuffer(pcm, dtype="<i2") * gain)
    return np.clip(samples, -_PEAK, _PEAK).astype("<i2").tobytes()


async def synthesize_default(
    request: TtsRequest,
    play: Callable[[bytes], None],
    *,
    stream_pcm: StreamPcm,
    timeout_ms: int,
) -> TtsResult:
    """기본음 전용 경로다. 등록 녹음과 샘플 ID는 모델로 보내지 않는다.

    제한 시간은 첫 조각까지만 잰다. 그 뒤에 조각이 멈췄는지는 재생기가 판단한다.
    """
    start = time.monotonic()
    first_ms = None
    error_code = None

    def elapsed() -> int:
        return round((time.monotonic() - start) * 1000)

    try:
        if timeout_ms <= 0:
            raise TimeoutError
        if not request.text.strip():
            raise ValueError("번역문이 비어 있습니다.")
        gain = GAINS[request.default_voice_id]
        speaker = SPEAKERS[request.default_voice_id]
        language = LANGUAGES[request.target_lang]
        async with (
            asyncio.timeout(timeout_ms / 1000) as limit,
            aclosing(stream_pcm(request.text, speaker, language)) as chunks,
        ):
            async for chunk in chunks:
                if first_ms is None:
                    if elapsed() >= timeout_ms:
                        raise TimeoutError
                    first_ms = elapsed()
                    limit.reschedule(None)
                play(_amplify(chunk, gain))
        if first_ms is None:
            raise ValueError("합성 음성이 비어 있습니다.")
    except TimeoutError:
        error_code = "TTS_TIMEOUT" if first_ms is None else "TTS_FAILED"
    except (KeyError, ValueError, OSError):
        error_code = "TTS_FAILED"
    return TtsResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        target_lang=request.target_lang,
        sample_rate_hz=SAMPLE_RATE_HZ if error_code is None else None,
        is_urgent=request.is_urgent,
        is_cancel=request.is_cancel,
        duration_ms=elapsed() if error_code else first_ms,
        error_code=error_code,
    )
