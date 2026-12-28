import asyncio
import io
import json
import wave
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import aiohttp
import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from interpretation.config import SpeechEndpoints
from interpretation.stages.qwen_speech import QwenSpeech
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.stages.voice_clone import InactiveSpeaker, VoiceClones

ROOT = Path(__file__).resolve().parents[2] / "contracts" / "voice"
SPEAKER = json.loads((ROOT / "check.request.json").read_text())
SYNTH = json.loads((ROOT / "synthesize.request.json").read_text())
REQUEST = TtsRequest("u1", "p_1", 1, "en", SYNTH["input"], True, False, "vs_123", "default_02")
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
        "profile",
        "invalid_profile",
        "ambiguous",
        "revoked",
        "bad_reference",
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
@pytest.mark.parametrize("raise_for_status", [False, True])
def test_계약과_재생_직전_철회_및_기본음_대체(mode: str, raise_for_status: bool) -> None:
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
            assert req.path.endswith("/reference")
            assert await req.json() == SPEAKER
            if mode == "inactive":
                return web.Response(status=403)
            if mode in ("failed", "left_during_default"):
                return web.Response(status=409)
            if mode == "profile":
                return web.json_response(json.loads((ROOT / "profile.response.json").read_text()))
            if mode == "invalid_profile":
                return web.json_response({"voice": "vivian"})
            if mode == "ambiguous":
                return web.json_response({"voice": "pp_" + "a" * 32, "ref_audio": "url"})
            if mode == "bad_reference":
                return web.json_response({"ref_audio": "https://example.invalid/other"})
            return web.json_response(json.loads((ROOT / "reference.response.json").read_text()))

        async def gpu(req: web.Request) -> web.Response:
            assert "Authorization" not in req.headers
            if mode == "profile":
                assert await req.json() == json.loads(
                    (ROOT / "synthesize.profile.request.json").read_text()
                )
            else:
                assert await req.json() == SYNTH
            if mode == "timeout":
                await asyncio.sleep(0.08)
            if mode == "slow_clone":
                await asyncio.sleep(1.1)
            data = wav_bytes()[44:]
            headers = {}
            if mode == "compressed":
                headers["Content-Encoding"] = "gzip"
            if mode == "invalid":
                headers["x-audio-sample-rate"] = "16000"
            if mode == "wrong_size":
                data = bytes(1440001)
            if mode == "silent":
                data = bytes(len(data))
            if mode == "truncated":
                data = data[:-1]
            return web.Response(body=data, content_type="audio/pcm", headers=headers)

        app = web.Application()
        app.router.add_post("/internal/voice-clones/{action}", handle)
        app.router.add_post("/gpu", gpu)
        async with (
            TestServer(app) as server,
            aiohttp.ClientSession(raise_for_status=raise_for_status) as session,
        ):
            token = {"disabled": "", "short_token": "incomplete"}.get(mode, TOKEN)
            client = VoiceClones(
                "r_123",
                session,
                str(server.make_url("/")),
                token,
                speech=QwenSpeech(session, SpeechEndpoints(str(server.make_url("/gpu")), "")),
            )
            play = []

            def emit_default(
                req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
            ) -> TtsResult:
                emit(b"default")
                return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

            default = AsyncMock(side_effect=emit_default)
            original = client.guard_original(REQUEST.participant_id, lambda _: True)
            result = await client.synthesize(
                REQUEST, play.append, default=default, timeout_ms=20 if mode == "timeout" else 1000
            )
            assert original("p_2") is (mode not in ("inactive", "left_during_default"))
            if mode in ("success", "profile"):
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

            async def emit_clone(
                req: TtsRequest, sample: str, emit: Callable[[bytes], None]
            ) -> None:
                emit(b"pcm")

            client._clone = AsyncMock(side_effect=emit_clone)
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


@pytest.mark.parametrize("mode", ["503", "timeout", "disconnect", "403", "401", "after403"])
@pytest.mark.parametrize("raise_for_status", [False, True])
def test_기본음은_통신_장애에_계속하고_권한_거부에_차단한다(
    mode: str, raise_for_status: bool
) -> None:
    async def scenario() -> None:
        played = []
        checks = []

        async def handle(req: web.Request) -> web.Response:
            checks.append(req.path)
            if mode == "timeout":
                await asyncio.sleep(0.4)
                return web.Response(status=403)
            if mode == "disconnect":
                req.transport.close()
                return web.Response()
            if mode == "after403":
                return web.Response(status=204 if len(checks) == 1 else 403)
            return web.Response(status=int(mode))

        async def default(
            req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            emit(b"basic")
            return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

        app = web.Application()
        app.router.add_post("/internal/voice-clones/check", handle)
        async with (
            TestServer(app) as server,
            aiohttp.ClientSession(raise_for_status=raise_for_status) as session,
        ):
            client = VoiceClones("r_123", session, str(server.make_url("/")), TOKEN)
            original = client.guard_original(REQUEST.participant_id, lambda _: True)
            result = await client.synthesize(
                replace(REQUEST, voice_sample_id=None),
                played.append,
                default=default,
                timeout_ms=750,
            )
            if mode in ("503", "401", "timeout", "disconnect"):
                assert played == [b"basic"] and not result.error_code and len(checks) == 2
                assert original("p_2")
            else:
                assert not played and result.error_code == "TTS_FAILED"
                assert not original("p_2")

    asyncio.run(scenario())


def test_403은_같은_화자의_대기_원음도_차단하고_재승인은_새_발화에만_적용한다() -> None:
    async def scenario() -> None:
        started, release = asyncio.Event(), asyncio.Event()
        statuses = iter([204, 403, 503, 204])

        async def handle(req: web.Request) -> web.Response:
            status = next(statuses)
            if not started.is_set():
                started.set()
                await release.wait()
            return web.Response(status=status)

        app = web.Application()
        app.router.add_post("/internal/voice-clones/check", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, str(server.make_url("/")), TOKEN)
            listeners = {"p_2"}

            def allowed(listener_id: str) -> bool:
                return listener_id in listeners

            queued = client.guard_original("p_1", allowed)
            other = client.guard_original("p_3", allowed)
            assert queued("p_2") and not queued("p_4")
            listeners.clear()
            assert not queued("p_2")
            listeners.add("p_2")

            # 먼저 보낸 확인의 성공 응답이 뒤늦게 와도 403을 덮어쓰면 안 된다.
            pending = asyncio.create_task(client.ready_ids("p_1", "vs_123", timeout_ms=1000))
            try:
                await asyncio.wait_for(started.wait(), 1)
                with pytest.raises(InactiveSpeaker):
                    await client.ready_ids("p_1", "vs_123", timeout_ms=1000)
                assert not queued("p_2") and other("p_2")
            finally:
                release.set()
            with pytest.raises(InactiveSpeaker):
                await pending

            assert not client.guard_original("p_1", allowed)("p_2")
            assert not await client.ready_ids("p_1", "vs_123", timeout_ms=1000)
            denied = client.guard_original("p_1", allowed)
            assert not denied("p_2")
            assert await client.ready_ids("p_1", "vs_123", timeout_ms=1000) == {"vs_123"}
            assert not queued("p_2") and not denied("p_2")
            assert client.guard_original("p_1", allowed)("p_2")

    asyncio.run(scenario())


def test_다른_언어에서_403을_받으면_같은_발화의_기본음도_버린다() -> None:
    async def scenario() -> None:
        async def handle(req: web.Request) -> web.Response:
            speaker = await req.json()
            return web.Response(status=403 if speaker["voice_sample_id"] else 204)

        app = web.Application()
        app.router.add_post("/internal/voice-clones/check", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, str(server.make_url("/")), TOKEN)
            played = []
            original = client.guard_original("p_1", lambda _: True)

            async def default(
                req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
            ) -> TtsResult:
                with pytest.raises(InactiveSpeaker):
                    await client.ready_ids("p_1", "vs_123", timeout_ms=150)
                emit(b"basic")
                return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

            result = await client.synthesize(
                replace(REQUEST, voice_sample_id=None),
                played.append,
                default=default,
                timeout_ms=750,
            )
            assert result.error_code == "TTS_FAILED"
            assert not played and not original("p_2")
            assert not client.guard_original("p_1", lambda _: True)("p_2")

    asyncio.run(scenario())


def test_기본음은_등록_자료_없이_CustomVoice에서_조각으로_받는다() -> None:
    async def scenario() -> None:
        bodies = []
        pcm = wav_bytes()[44:]

        async def handle(req: web.Request) -> web.Response:
            bodies.append(await req.json())
            assert "Authorization" not in req.headers
            body = bytes(960 * 10) + pcm if len(bodies) == 1 else wav_bytes()
            return web.Response(body=body, content_type="audio/pcm")

        app = web.Application()
        app.router.add_post("/gpu", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            speech = QwenSpeech(session, SpeechEndpoints("", str(server.make_url("/gpu"))))
            received = [c async for c in speech.default_voice(REQUEST.text, "vivian", "english")]
            # 앞 무음 200ms 중 말 직전의 100ms만 남긴다.
            assert b"".join(received) == bytes(960 * 5) + pcm
            assert bodies == [json.loads((ROOT / "default.request.json").read_text())]
            with pytest.raises(ValueError):
                [c async for c in speech.default_voice(REQUEST.text, "vivian", "english")]

    asyncio.run(scenario())


@pytest.mark.parametrize("revoke", [True, False])
def test_복제음은_첫_조각부터_전달하고_도중에_철회되면_기본음으로_반복하지_않는다(
    revoke: bool,
) -> None:
    async def scenario() -> None:
        first = asyncio.Event()
        played = []

        async def handle(req: web.Request) -> web.Response:
            if req.path.endswith("/reference"):
                return web.json_response(json.loads((ROOT / "reference.response.json").read_text()))
            return web.Response(status=409 if revoke and first.is_set() else 204)

        async def stream(req: web.Request) -> web.StreamResponse:
            res = web.StreamResponse(headers={"Content-Type": "audio/pcm"})
            await res.prepare(req)
            await res.write(bytes(960 * 10) + wav_bytes()[44:])
            await asyncio.wait_for(first.wait(), timeout=0.5)
            await res.write(wav_bytes()[44:])
            return res

        def emit(data: bytes) -> None:
            first.set()
            played.append(data)

        app = web.Application()
        app.router.add_post("/gpu", stream)
        app.router.add_post("/internal/voice-clones/{action}", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            client = VoiceClones(
                "r_123",
                session,
                str(server.make_url("/")),
                TOKEN,
                speech=QwenSpeech(session, SpeechEndpoints(str(server.make_url("/gpu")), "")),
            )
            default = AsyncMock()
            result = await client.synthesize(REQUEST, emit, default=default, timeout_ms=1500)
            assert played[0] == bytes(4800) + wav_bytes()[44:]
            assert len(played) == (1 if revoke else 2)
            assert result.error_code == ("TTS_FAILED" if revoke else None)
            default.assert_not_called()

    asyncio.run(scenario())


def test_서버_A_토큰이_공통_헤더에_있으면_GPU로_보내지_않는다() -> None:
    async def scenario() -> None:
        async with aiohttp.ClientSession(headers={"Authorization": "Bearer " + TOKEN}) as session:
            with pytest.raises(ValueError, match="공통 인증"):
                QwenSpeech(session)

    asyncio.run(scenario())


@pytest.mark.parametrize("status", [200, 503])
def test_화자_조회_중_철회되면_늦은_응답으로_GPU에_번역문을_보내지_않는다(status: int) -> None:
    async def scenario() -> None:
        started, release = asyncio.Event(), asyncio.Event()
        checks = iter([403, 204, 204])

        async def handle(req: web.Request) -> web.Response:
            if req.path.endswith("/check"):
                return web.Response(status=next(checks))
            started.set()
            await release.wait()
            return web.json_response({"voice": "pp_" + "a" * 32}, status=status)

        app = web.Application()
        app.router.add_post("/internal/voice-clones/{action}", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, str(server.make_url("/")), TOKEN)
            client.speech.clone = Mock(side_effect=ValueError("호출되면 안 됨"))
            default = AsyncMock(
                return_value=TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)
            )
            played = []
            pending = asyncio.create_task(
                client.synthesize(REQUEST, played.append, default=default, timeout_ms=1500)
            )
            await asyncio.wait_for(started.wait(), timeout=1)
            try:
                with pytest.raises(InactiveSpeaker):
                    await client.ready_ids("p_1", "vs_123", timeout_ms=150)
            finally:
                release.set()
            result = await pending
            client.speech.clone.assert_not_called()
            default.assert_not_called()
            assert not played and result.error_code == "TTS_FAILED"
            assert not client.guard_original("p_1", lambda _: True)("p_2")

    asyncio.run(scenario())


@pytest.mark.parametrize("status", [204, 403])
def test_기본음은_첫_소리_직전에_확인하고_허용되면_나머지를_기다리지_않는다(status: int) -> None:
    async def scenario() -> None:
        checks = []
        checked, heard, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()
        played = []

        async def handle(req: web.Request) -> web.Response:
            checks.append(req.path)
            if len(checks) == 1:
                return web.Response(status=204)
            checked.set()
            return web.Response(status=status)

        async def default(
            req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            emit(b"first")
            assert not played
            await checked.wait()
            if status == 204:
                await heard.wait()
                assert played == [b"first"]
            else:
                await finish.wait()
            emit(b"last")
            return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

        def play(pcm: bytes) -> None:
            played.append(pcm)
            heard.set()

        app = web.Application()
        app.router.add_post("/internal/voice-clones/check", handle)
        async with TestServer(app) as server, aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, str(server.make_url("/")), TOKEN)
            asyncio.get_running_loop().call_later(0.1, finish.set)
            result = await client.synthesize(
                replace(REQUEST, voice_sample_id=None), play, default=default, timeout_ms=1000
            )
        assert len(checks) == 2
        if status == 204:
            assert played == [b"first", b"last"] and result.error_code is None
        else:
            assert not played and result.error_code == "TTS_FAILED"

    asyncio.run(scenario())


@pytest.mark.parametrize("voice", ["복제", "기본"])
def test_첫_조각이_제한_안에_나오면_합성이_제한보다_길어도_끝까지_넘긴다(voice: str) -> None:
    async def scenario() -> None:
        async def speak(emit: Callable[[bytes], None]) -> None:
            emit(b"first")
            await asyncio.sleep(0.4)
            emit(b"last")

        async def clone(req: TtsRequest, sample: str, emit: Callable[[bytes], None]) -> None:
            await speak(emit)

        async def default(
            req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            await speak(emit)
            return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

        async with aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, "http://localhost", TOKEN)
            client._clone = clone
            client._active = AsyncMock(return_value=True)
            played = []
            result = await client.synthesize(
                REQUEST if voice == "복제" else replace(REQUEST, voice_sample_id=None),
                played.append,
                default=default,
                timeout_ms=300,
            )
            assert played == [b"first", b"last"] and result.error_code is None
            assert result.duration_ms < 300  # 첫 조각까지 걸린 시간이다.

    asyncio.run(scenario())


@pytest.mark.parametrize("voice", ["복제", "기본"])
def test_마지막_조각_뒤에_동의가_거부되면_성공으로_끝내지_않는다(voice: str) -> None:
    async def scenario() -> None:
        async with aiohttp.ClientSession() as session:
            client = VoiceClones("r_123", session, "http://localhost", TOKEN)

            async def speak(emit: Callable[[bytes], None]) -> None:
                emit(b"last")
                await asyncio.sleep(0.01)
                # 같은 화자의 다른 언어 합성이 먼저 403을 받았다.
                with pytest.raises(InactiveSpeaker):
                    client._access["p_1"].deny()

            async def clone(req: TtsRequest, sample: str, emit: Callable[[bytes], None]) -> None:
                await speak(emit)

            async def default(
                req: TtsRequest, emit: Callable[[bytes], None], *, timeout_ms: int
            ) -> TtsResult:
                await speak(emit)
                return TtsResult("u1", "p_1", "en", 24000, True, False, 1, None)

            client._clone = clone
            client._active = AsyncMock(return_value=True)
            result = await client.synthesize(
                REQUEST if voice == "복제" else replace(REQUEST, voice_sample_id=None),
                lambda _: None,
                default=default,
                timeout_ms=1000,
            )
            assert result.error_code == "TTS_FAILED" and result.sample_rate_hz is None

    asyncio.run(scenario())
