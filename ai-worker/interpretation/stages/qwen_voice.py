"""PP-17 기본 목소리를 Qwen3-TTS CustomVoice 음색과 연결한다."""

import asyncio
import io
import math
import sys
import time
import wave
from array import array
from collections.abc import Awaitable, Callable

from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.stages.voice import DEFAULT_VOICE_POOL

SAMPLE_RATE_HZ = 24_000
SPEAKERS = dict(zip(DEFAULT_VOICE_POOL, ("ryan", "vivian", "aiden", "serena"), strict=True))
LANGUAGES = {"ko": "korean", "en": "english", "ja": "japanese", "zh": "chinese"}

type FetchWav = Callable[[str, str, str], Awaitable[bytes]]


def _balance_volume(pcm: bytes) -> bytes:
    # 화자 간 음량 차이를 줄인다. 한 발화에는 같은 배율을 적용해 말의 강약을 유지한다.
    samples = array("h", pcm)
    if sys.byteorder != "little":
        samples.byteswap()
    rms = math.sqrt(sum(x * x for x in samples) / len(samples))
    if rms == 0:
        raise ValueError("무음입니다.")
    # 평균 레벨 목표는 -20 dBFS다. 증폭은 약 12 dB까지, 피크는 최대치의 95%까지 허용한다.
    gain = min(32768 * 0.1 / rms, 4.0, 32768 * 0.95 / max(map(abs, samples)))
    balanced = array("h", (round(x * gain) for x in samples))
    if sys.byteorder != "little":
        balanced.byteswap()
    return balanced.tobytes()


def _read_pcm(data: bytes) -> bytes:
    # 재생기가 24 kHz 모노 PCM16을 기대하므로 다른 형식을 그대로 재생하지 않는다.
    with wave.open(io.BytesIO(data), "rb") as wav:
        if (
            wav.getframerate() != SAMPLE_RATE_HZ
            or wav.getnchannels() != 1
            or wav.getsampwidth() != 2
            or wav.getcomptype() != "NONE"
        ):
            raise ValueError("지원하지 않는 음성 형식입니다.")
        frames = wav.getnframes()
        pcm = wav.readframes(frames)
        if not frames or len(pcm) != frames * 2:
            raise ValueError("합성 음성이 비어 있거나 잘렸습니다.")
        return _balance_volume(pcm)


async def synthesize_default(
    request: TtsRequest,
    play: Callable[[bytes], None],
    *,
    fetch_wav: FetchWav,
    timeout_ms: int,
) -> TtsResult:
    """기본음 전용 경로다. 등록 녹음과 샘플 ID는 모델로 보내지 않는다."""
    start = time.monotonic()
    error_code = None
    try:
        if timeout_ms <= 0:
            raise TimeoutError
        if not request.text.strip():
            raise ValueError("번역문이 비어 있습니다.")
        speaker = SPEAKERS[request.default_voice_id]
        language = LANGUAGES[request.target_lang]
        async with asyncio.timeout(timeout_ms / 1000):
            wav = await fetch_wav(request.text, speaker, language)
            pcm = _read_pcm(wav)
        if time.monotonic() - start >= timeout_ms / 1000:
            raise TimeoutError
    except TimeoutError:
        error_code = "TTS_TIMEOUT"
    except (KeyError, ValueError, OSError, EOFError, wave.Error):
        error_code = "TTS_FAILED"
    duration_ms = round((time.monotonic() - start) * 1000)
    if error_code is None:
        play(pcm)
    return TtsResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        target_lang=request.target_lang,
        sample_rate_hz=SAMPLE_RATE_HZ if error_code is None else None,
        is_urgent=request.is_urgent,
        is_cancel=request.is_cancel,
        duration_ms=duration_ms,
        error_code=error_code,
    )
