import asyncio
import io
import json
import wave
from collections.abc import Callable
from pathlib import Path
from unittest.mock import AsyncMock

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.stages.voice_clone import VoiceClones

ROOT = Path(__file__).resolve().parents[2] / "contracts" / "voice"
SPEAKER = json.loads((ROOT / "check.request.json").read_text())
SYNTH = json.loads((ROOT / "synthesize.request.json").read_text())
REQUEST = TtsRequest("u1", "p_1", 1, "en", SYNTH["text"], True, False, "vs_123", "default_02")
TOKEN = "a" * 32


def wav_bytes(rate: int = 24000) -> bytes:
    data = io.BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", ""))
        wav.writeframes(b"\x01\x10" * 960)
    return data.getvalue()


@pytest.mark.parametrize(
    "mode",
    [
        "success",
        "revoked",
        "failed",
        "invalid",
        "truncated",
        "compressed",
        "wrong_size",
        "silent",
        "slow_clone",
        "disabled",
        "short_token",
        "timeout",
        "inactive",
        "left_during_default",
    ],
)
def test_계약과_재생_직전_철회_및_기본음_대체(mode: str) -> None:
    async def scenario() -> None:
        calls = []

        async def handle(req: web.Request) -> web.Response:
            assert req.headers["Authorization"] == "Bearer " + TOKEN
            calls.append(req.path)
            if req.path.endswith("/check"):
                who = await req.json()
                if who == {**SPEAKER, "voice_sample_id": None}:
                    return web.Response(
                        status=403 if mode == "left_during_default" and len(calls) > 2 else 204
                    )
                assert who == SPEAKER
                return web.Response(status=409 if mode == "revoked" else 204)
            assert await req.json() == SYNTH
            if mode == "inactive":
                return web.Response(status=403)
            if mode in ("failed", "left_during_default"):
                return web.Response(status=409)
            if mode == "timeout":
                await asyncio.sleep(0.08)
            if mode == "slow_clone":
                await asyncio.sleep(1.1)
            data = wav_bytes(16000 if mode == "invalid" else 24000)
            if mode == "compressed":
                import gzip

                return web.Response(
                    body=gzip.compress(data),
                    content_type="audio/wav",
                    headers={"Content-Encoding": "gzip"},
                )
            if mode == "wrong_size":
                data += b"junk"
            if mode == "silent":
                data = data[:44] + bytes(len(data) - 44)
            return web.Response(
                body=data[:-2] if mode == "truncated" else data, content_type="audio/wav"
            )

        app = web.Application()
        app.router.add_post("/internal/voice-clones/{action}", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            token = {"disabled": "", "short_token": "incomplete"}.get(mode, TOKEN)
            client = VoiceClones("r_123", session, str(server.make_url("/")), token)
            play = []

            def emit_default(
                req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
            ) -> TtsResult:
                emit(b"default")
                return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

            default = AsyncMock(side_effect=emit_default)
            result = await client.synthesize(
                REQUEST, play.append, default=default, timeout_ms=20 if mode == "timeout" else 1000
            )
            if mode == "success":
                assert play == [wav_bytes()[44:]]
                assert len(calls) == 2 and result.sample_rate_hz == 24000 and result.is_urgent
                default.assert_not_called()
            elif mode == "short_token":
                assert not calls and not play and result.error_code == "TTS_FAILED"
                default.assert_not_called()
            elif mode == "timeout":
                assert not play and result.error_code == "TTS_TIMEOUT"
                default.assert_not_called()
            else:
                if mode in ("inactive", "left_during_default"):
                    assert not play and result.error_code == "TTS_FAILED"
                    if mode == "inactive":
                        default.assert_not_called()
                    return
                assert play == [b"default"] and result.error_code is None
                default.assert_awaited_once()
                req = default.await_args.args[0]
                assert req.voice_sample_id is None and req.default_voice_id == "default_02"
                if mode == "disabled":
                    assert not calls
                if mode == "revoked":
                    assert len(calls) == 4

    asyncio.run(scenario())


def test_취소하면_재생하거나_재합성하지_않는다() -> None:
    async def scenario() -> None:
        async with aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, "http://localhost", TOKEN)
            client._clone = AsyncMock(side_effect=asyncio.CancelledError)
            default = AsyncMock()
            play = []
            with pytest.raises(asyncio.CancelledError):
                await client.synthesize(REQUEST, play.append, default=default, timeout_ms=1000)
            default.assert_not_called()
            assert not play

    asyncio.run(scenario())


def test_확정_번역만_같은_방의_준비된_화자와_연결한다() -> None:
    from dataclasses import replace
    from unittest.mock import Mock

    from interpretation.room_snapshot import RoomSnapshot
    from interpretation.stages.translation import TranslationResult

    async def scenario() -> None:
        translation = TranslationResult(
            **json.loads((ROOT.parent / "stages/translation.result.json").read_text())
        )
        participant = {"voice_clone_on": True, "voice_sample_id": "vs_123"}
        snapshot = RoomSnapshot("r_123", 1, 1, "game", {"p_1": participant}, ())
        async with aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, "http://localhost", TOKEN)
            client.ready_ids = AsyncMock(return_value={"vs_123"})
            client._clone = AsyncMock(return_value=b"pcm")
            build = Mock(return_value=REQUEST)
            default = AsyncMock()
            played = []

            async def run(t: TranslationResult, room: RoomSnapshot) -> TtsResult | None:
                return await client.synthesize_translation(
                    t,
                    room,
                    played.append,
                    sequence=1,
                    build_request=build,
                    default=default,
                    timeout_ms=500,
                )

            assert (
                await run(replace(translation, error_code="TRANSLATION_FAILED"), snapshot) is None
            )
            assert await run(translation, replace(snapshot, room_id="other")) is None
            assert await run(translation, replace(snapshot, participants={})) is None
            client.ready_ids.assert_not_called()
            result = await run(translation, snapshot)
            assert result and not result.error_code and played == [b"pcm"]
            build.assert_called_once_with(
                translation, snapshot, sequence=1, ready_voice_sample_ids={"vs_123"}
            )
            default.assert_not_called()
            build.side_effect = ValueError("기본 목소리 누락")
            assert await run(translation, snapshot) is None
            assert played == [b"pcm"]
            default.assert_not_called()

    asyncio.run(scenario())


def test_복제_요청만_먼저_만료되면_남은_시간에_기본음으로_바꾼다() -> None:
    async def scenario() -> None:
        async with aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, "http://localhost", TOKEN)
            client._clone = AsyncMock(side_effect=TimeoutError)
            client._active = AsyncMock(return_value=True)

            async def default(
                req: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
            ) -> TtsResult:
                assert req.voice_sample_id is None and 0 < timeout_ms <= 500
                play(b"basic")
                return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

            played = []
            result = await client.synthesize(
                REQUEST, played.append, default=default, timeout_ms=500
            )
            assert played == [b"basic"] and result.error_code is None

    asyncio.run(scenario())
