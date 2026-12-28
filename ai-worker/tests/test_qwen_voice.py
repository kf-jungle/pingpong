import asyncio
import json
import struct
from collections.abc import AsyncIterator, Iterator
from dataclasses import replace
from pathlib import Path
from unittest.mock import Mock, call, patch

import pytest

from interpretation.stages.qwen_voice import GAINS, LANGUAGES, SPEAKERS, synthesize_default
from interpretation.stages.tts import TtsRequest
from interpretation.stages.voice import DEFAULT_VOICE_POOL

CONTRACT = Path(__file__).resolve().parents[2] / "contracts/stages/tts.request.json"
REQUEST = TtsRequest(**json.loads(CONTRACT.read_text()))
PCM = struct.pack("<hh", 3277, -3277) * 240


def streaming(*chunks: bytes | Exception) -> Mock:
    async def stream(text: str, voice: str, language: str) -> AsyncIterator[bytes]:
        for chunk in chunks:
            if isinstance(chunk, Exception):
                raise chunk
            yield chunk

    return Mock(side_effect=stream)


@pytest.fixture(autouse=True)
def _unit_gain() -> Iterator[None]:
    # 음색마다 잰 실제 배율이 바뀌어도 이 파일의 기대값은 그대로다.
    with patch.dict(GAINS, dict.fromkeys(GAINS, 1.0)):
        yield


@pytest.mark.parametrize("lang", ["ko", "en", "ja", "zh"])
def test_목표_언어마다_네_음색을_구분하고_받은_조각을_바로_넘긴다(lang: str) -> None:
    voices = set()
    for voice_id in DEFAULT_VOICE_POOL:
        request = replace(REQUEST, target_lang=lang, default_voice_id=voice_id, is_urgent=True)
        stream, play = streaming(PCM, PCM[:480]), Mock()
        result = asyncio.run(synthesize_default(request, play, stream_pcm=stream, timeout_ms=500))
        stream.assert_called_once_with(request.text, SPEAKERS[voice_id], LANGUAGES[lang])
        voices.add(stream.call_args.args[1])
        assert play.call_args_list == [call(PCM), call(PCM[:480])]
        assert result.error_code is None
        assert result.sample_rate_hz == 24000
        assert result.is_urgent and result.utterance_id == request.utterance_id
        assert result.participant_id == request.participant_id and result.target_lang == lang
    assert len(voices) == 4


def test_음성이_오지_않으면_실패를_알린다() -> None:
    play = Mock()
    result = asyncio.run(synthesize_default(REQUEST, play, stream_pcm=streaming(), timeout_ms=500))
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
    stream, play = streaming(PCM), Mock()
    result = asyncio.run(synthesize_default(request_data, play, stream_pcm=stream, timeout_ms=500))
    assert result.error_code == "TTS_FAILED"
    stream.assert_not_called()
    play.assert_not_called()


@pytest.mark.parametrize("sent", [0, 1])
@pytest.mark.parametrize(
    "error, code", [(ConnectionError(), "TTS_FAILED"), (TimeoutError(), "TTS_TIMEOUT")]
)
def test_모델_오류를_알리고_첫_조각_뒤의_시간_초과는_실패로_구분한다(
    error: Exception, code: str, sent: int
) -> None:
    play = Mock()
    stream = streaming(*[PCM] * sent, error)
    result = asyncio.run(synthesize_default(REQUEST, play, stream_pcm=stream, timeout_ms=500))
    assert result.error_code == ("TTS_FAILED" if sent else code)
    assert play.call_count == sent


def test_시간_초과와_작업_취소_뒤에는_재생하지_않는다() -> None:
    async def run() -> None:
        started = asyncio.Event()
        play = Mock()

        async def blocked(text: str, voice: str, language: str) -> AsyncIterator[bytes]:
            started.set()
            await asyncio.Future()
            yield PCM

        result = await synthesize_default(REQUEST, play, stream_pcm=blocked, timeout_ms=5)
        assert result.error_code == "TTS_TIMEOUT"
        started.clear()
        task = asyncio.create_task(
            synthesize_default(REQUEST, play, stream_pcm=blocked, timeout_ms=500)
        )
        await asyncio.wait_for(started.wait(), 1)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        play.assert_not_called()

    asyncio.run(run())


def test_제한_시간은_첫_조각까지만_재고_걸린_시간도_첫_조각까지다() -> None:
    async def slow(text: str, voice: str, language: str) -> AsyncIterator[bytes]:
        yield PCM
        await asyncio.sleep(0.3)
        yield PCM

    play = Mock()
    result = asyncio.run(synthesize_default(REQUEST, play, stream_pcm=slow, timeout_ms=200))
    assert play.call_count == 2 and result.error_code is None
    assert result.duration_ms < 200


def test_한_문장의_모든_조각에_음색별_배율_하나를_쓰고_큰_소리는_한도에서_자른다() -> None:
    chunks = [struct.pack("<hh", 500, -500), struct.pack("<hh", 5000, -20000)]
    play = Mock()
    with patch.dict(GAINS, {REQUEST.default_voice_id: 2.0}):
        asyncio.run(
            synthesize_default(REQUEST, play, stream_pcm=streaming(*chunks), timeout_ms=500)
        )
    # 20000의 두 배는 16비트를 넘으므로 최대치의 95%에서 멈춘다.
    assert play.call_args_list == [
        call(struct.pack("<hh", 1000, -1000)),
        call(struct.pack("<hh", 10000, -31130)),
    ]
