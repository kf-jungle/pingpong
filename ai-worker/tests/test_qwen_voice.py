import asyncio
import io
import json
import struct
import wave
from dataclasses import replace
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest

from interpretation.stages.qwen_voice import LANGUAGES, SPEAKERS, synthesize_default
from interpretation.stages.tts import TtsRequest
from interpretation.stages.voice import DEFAULT_VOICE_POOL

CONTRACT = Path(__file__).resolve().parents[2] / "contracts/stages/tts.request.json"
REQUEST = TtsRequest(**json.loads(CONTRACT.read_text()))
PCM = struct.pack("<hh", 3277, -3277) * 240


def wav_bytes(pcm: bytes = PCM, rate: int = 24000, channels: int = 1, width: int = 2) -> bytes:
    data = io.BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setparams((channels, width, rate, 0, "NONE", ""))
        wav.writeframes(pcm)
    return data.getvalue()


@pytest.mark.parametrize("lang", ["ko", "en", "ja", "zh"])
def test_목표_언어마다_네_음색을_구분하고_재생기에_PCM만_넘긴다(lang: str) -> None:
    voices = set()
    for voice_id in DEFAULT_VOICE_POOL:
        request = replace(REQUEST, target_lang=lang, default_voice_id=voice_id, is_urgent=True)
        fetch, play = AsyncMock(return_value=wav_bytes()), Mock()
        result = asyncio.run(synthesize_default(request, play, fetch_wav=fetch, timeout_ms=500))
        fetch.assert_awaited_once_with(request.text, SPEAKERS[voice_id], LANGUAGES[lang])
        voices.add(fetch.await_args.args[1])
        play.assert_called_once_with(PCM)
        assert result.error_code is None
        assert result.sample_rate_hz == 24000
        assert result.is_urgent and result.utterance_id == request.utterance_id
        assert result.participant_id == request.participant_id and result.target_lang == lang
    assert len(voices) == 4


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"not a wav",
        wav_bytes(b""),
        wav_bytes(bytes(960)),
        wav_bytes()[:-2],
        wav_bytes(rate=16000),
        wav_bytes(channels=2),
        wav_bytes(width=1),
    ],
)
def test_비어있거나_잘못된_형식은_재생하지_않는다(data: bytes) -> None:
    play = Mock()
    result = asyncio.run(
        synthesize_default(REQUEST, play, fetch_wav=AsyncMock(return_value=data), timeout_ms=500)
    )
    assert result.error_code == "TTS_FAILED"
    assert result.sample_rate_hz is None
    play.assert_not_called()


@pytest.mark.parametrize(
    "request_data",
    [
        replace(REQUEST, default_voice_id="invalid"),
        replace(REQUEST, target_lang="unknown"),
        replace(REQUEST, text=" "),
    ],
)
def test_지원하지_않는_입력은_모델을_호출하지_않는다(request_data: TtsRequest) -> None:
    fetch, play = AsyncMock(), Mock()
    result = asyncio.run(synthesize_default(request_data, play, fetch_wav=fetch, timeout_ms=500))
    assert result.error_code == "TTS_FAILED"
    fetch.assert_not_called()
    play.assert_not_called()


@pytest.mark.parametrize(
    "error, code", [(ConnectionError(), "TTS_FAILED"), (TimeoutError(), "TTS_TIMEOUT")]
)
def test_모델_오류는_음성_없이_실패를_알린다(error: Exception, code: str) -> None:
    play = Mock()
    result = asyncio.run(
        synthesize_default(REQUEST, play, fetch_wav=AsyncMock(side_effect=error), timeout_ms=500)
    )
    assert result.error_code == code
    play.assert_not_called()


def test_시간_초과와_작업_취소_뒤에는_재생하지_않는다() -> None:
    async def run() -> None:
        started = asyncio.Event()
        play = Mock()

        async def blocked(text: str, voice: str, language: str) -> bytes:
            started.set()
            await asyncio.Future()
            return PCM

        result = await synthesize_default(REQUEST, play, fetch_wav=blocked, timeout_ms=5)
        assert result.error_code == "TTS_TIMEOUT"
        started.clear()
        task = asyncio.create_task(
            synthesize_default(REQUEST, play, fetch_wav=blocked, timeout_ms=500)
        )
        await asyncio.wait_for(started.wait(), 1)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        play.assert_not_called()

    asyncio.run(run())


@pytest.mark.parametrize("sample,expected", [(512, 2048), (3277, 3277), (26000, 3277)])
def test_음색별_음량을_맞추되_작은_소리를_과도하게_키우지_않는다(
    sample: int, expected: int
) -> None:
    fetch = AsyncMock(return_value=wav_bytes(struct.pack("<hh", sample, -sample)))
    play = Mock()
    asyncio.run(synthesize_default(REQUEST, play, fetch_wav=fetch, timeout_ms=500))
    play.assert_called_once_with(struct.pack("<hh", expected, -expected))


def test_한_순간만_큰_소리도_잘리지_않는다() -> None:
    fetch = AsyncMock(return_value=wav_bytes(struct.pack("<h", -32768) + bytes(958)))
    play = Mock()
    asyncio.run(synthesize_default(REQUEST, play, fetch_wav=fetch, timeout_ms=500))
    assert struct.unpack_from("<h", play.call_args.args[0])[0] == -31130
