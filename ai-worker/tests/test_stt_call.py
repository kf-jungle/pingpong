"""실제 모델 대신 이 컴퓨터 안에 띄운 작은 서버로 STT 호출을 시험한다."""

import asyncio
import io
import logging
import socket
import wave
from collections.abc import Awaitable, Callable
from dataclasses import replace

import aiohttp
import pytest
from aiohttp import web

from interpretation.config import SttConfig
from interpretation.stages.glossary import Term
from interpretation.stages.stt import SttRequest, SttResult, transcribe

SILENCE = b"\x00\x00" * 1600
REQUEST = SttRequest(utterance_id="u_9", participant_id="p_9", speak_lang="ko", is_final=True)
Handler = Callable[[web.Request], Awaitable[web.Response]]


def call(
    handler: Handler,
    *,
    request: SttRequest = REQUEST,
    timeout_ms: int = 1000,
    send_terms: bool = False,
    times: int = 1,
    share_session: bool = False,
) -> list[SttResult]:
    async def run() -> list[SttResult]:
        app = web.Application()
        app.router.add_post("/v1/audio/transcriptions", handler)
        runner = web.AppRunner(app, shutdown_timeout=0)
        await runner.setup()
        try:
            await web.TCPSite(runner, "127.0.0.1", 0).start()
            port = runner.addresses[0][1]
            config = SttConfig(
                provider="vllm",
                url=f"http://127.0.0.1:{port}/v1",
                timeout_ms=timeout_ms,
                send_terms=send_terms,
            )
            if not share_session:
                return [await transcribe(request, SILENCE, config=config) for _ in range(times)]
            async with aiohttp.ClientSession() as session:
                return [
                    await transcribe(request, SILENCE, config=config, session=session)
                    for _ in range(times)
                ]
        finally:
            await runner.cleanup()

    return asyncio.run(run())


def test_서버가_준_글을_요청한_발화의_결과로_돌려준다() -> None:
    async def handler(_: web.Request) -> web.Response:
        return web.json_response({"text": " 거기 들어가지 마. "})

    [result] = call(handler)

    assert (result.utterance_id, result.participant_id) == ("u_9", "p_9")
    assert (result.speak_lang, result.is_final) == ("ko", True)
    assert (result.text, result.words, result.error_code) == ("거기 들어가지 마.", (), None)


def test_소리를_WAV로_감싸_언어와_모델을_함께_보낸다() -> None:
    received = {}

    async def handler(request: web.Request) -> web.Response:
        received.update(await request.post())
        received["file"] = received["file"].file.read()
        return web.json_response({"text": "확인"})

    call(handler)

    with wave.open(io.BytesIO(received.pop("file"))) as wav:
        assert (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) == (16000, 1, 2)
        assert wav.readframes(wav.getnframes()) == SILENCE
    assert received == {
        "model": "Qwen/Qwen3-ASR-0.6B",
        "language": "ko",
        "temperature": "0",
        "response_format": "json",
    }


def test_제한_시간을_넘기면_기다리지_않고_시간_초과로_알린다() -> None:
    async def handler(_: web.Request) -> web.Response:
        await asyncio.sleep(5)
        return web.json_response({"text": "늦은 글"})

    [result] = call(handler, timeout_ms=50)

    assert (result.text, result.error_code) == ("", "STT_TIMEOUT")
    assert 40 <= result.duration_ms < 1000


def test_응답을_조금씩_보내도_전체_시간으로_끊는다() -> None:
    async def handler(request: web.Request) -> web.StreamResponse:
        response = web.StreamResponse(headers={"Content-Type": "application/json"})
        await response.prepare(request)
        for _ in range(100):
            await response.write(b" ")
            await asyncio.sleep(0.02)
        return response

    [result] = call(handler, timeout_ms=100)

    assert result.error_code == "STT_TIMEOUT"
    assert result.duration_ms < 1000


@pytest.mark.parametrize(
    "response",
    [
        {"status": 500, "text": "서버 오류"},
        {"text": "<html>", "content_type": "text/html"},
        {"text": "{깨진", "content_type": "application/json"},
        {"text": "[]", "content_type": "application/json"},
        {"text": '{"text": null}', "content_type": "application/json"},
    ],
    ids=["500", "html", "깨진_json", "다른_모양", "빈_text"],
)
def test_쓸_수_없는_응답은_실패로_알린다(response: dict) -> None:
    async def handler(_: web.Request) -> web.Response:
        return web.Response(**response)

    [result] = call(handler)

    assert (result.text, result.error_code) == ("", "STT_FAILED")


def test_서버에_연결할_수_없으면_실패로_알린다() -> None:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        unused_port = sock.getsockname()[1]
    config = SttConfig(provider="vllm", url=f"http://127.0.0.1:{unused_port}/v1", timeout_ms=5000)

    result = asyncio.run(transcribe(REQUEST, SILENCE, config=config))

    assert result.error_code == "STT_FAILED"


def test_말소리가_없어_빈_글이_오면_실패가_아니다() -> None:
    async def handler(_: web.Request) -> web.Response:
        return web.json_response({"text": ""})

    [result] = call(handler)

    assert (result.text, result.error_code) == ("", None)


def test_세션을_함께_쓰면_연결을_다시_쓴다() -> None:
    connections = set()

    async def handler(request: web.Request) -> web.Response:
        connections.add(request.transport.get_extra_info("peername"))
        return web.json_response({"text": "확인"})

    call(handler, times=3, share_session=True)

    assert len(connections) == 1


def test_방이_끝나_취소하면_결과로_바꾸지_않고_멈춘다() -> None:
    async def handler(_: web.Request) -> web.Response:
        await asyncio.sleep(5)
        return web.json_response({"text": "늦은 글"})

    async def run() -> None:
        app = web.Application()
        app.router.add_post("/v1/audio/transcriptions", handler)
        runner = web.AppRunner(app, shutdown_timeout=0)
        await runner.setup()
        try:
            await web.TCPSite(runner, "127.0.0.1", 0).start()
            url = f"http://127.0.0.1:{runner.addresses[0][1]}/v1"
            config = SttConfig(provider="vllm", url=url, timeout_ms=5000)
            task = asyncio.create_task(transcribe(REQUEST, SILENCE, config=config))
            await asyncio.sleep(0.05)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        finally:
            await runner.cleanup()

    asyncio.run(run())


def test_인식한_글은_로그에_남기지_않는다(caplog: pytest.LogCaptureFixture) -> None:
    async def handler(_: web.Request) -> web.Response:
        return web.json_response({"text": "비밀 이야기"})

    with caplog.at_level(logging.DEBUG):
        call(handler)

    assert "utterance_id=u_9" in caplog.text
    assert "비밀 이야기" not in caplog.text


def test_가짜_응답도_로그에서_구분된다(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO):
        result = asyncio.run(transcribe(REQUEST, SILENCE))

    assert "provider=fake" in caplog.text
    assert result.text not in caplog.text


def test_실패한_까닭은_남기고_서버_응답은_남기지_않는다(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def handler(_: web.Request) -> web.Response:
        return web.Response(status=404, text="서버가 돌려준 내용")

    with caplog.at_level(logging.DEBUG):
        call(handler)

    assert "error_code=STT_FAILED reason=ClientResponseError(404)" in caplog.text
    assert "서버가 돌려준 내용" not in caplog.text


@pytest.mark.parametrize(
    ("send_terms", "speak_lang", "expected"),
    [(False, "ko", None), (True, "ko", "확킬, 연막"), (True, "en", "confirm the kill, smoke")],
)
def test_용어는_켰을_때만_말하는_언어로_보낸다(
    send_terms: bool, speak_lang: str, expected: str | None
) -> None:
    received = {}

    async def handler(request: web.Request) -> web.Response:
        received.update(await request.post())
        return web.json_response({"text": "확인"})

    terms = (
        Term("t_1", "GAME", "확킬", "ko", {"en": "confirm the kill"}),
        Term("t_2", "GAME", "smoke", "en", {"ko": "연막"}),
        Term("t_3", "ROOM", "연막", "ko", {"en": "smoke"}),
        Term("t_4", "ROOM", "敵", "ja", {}),
    )
    call(
        handler,
        request=replace(REQUEST, speak_lang=speak_lang, terms=terms),
        send_terms=send_terms,
    )

    assert received.get("prompt") == expected


def test_진단에는_실패한_서버의_상태와_예외_종류만_남긴다(caplog: pytest.LogCaptureFixture) -> None:
    import time

    from interpretation.diagnostics import recording

    async def handler(_: web.Request) -> web.Response:
        return web.Response(status=503, text="secret payload")

    with recording("utterance", "u_" + "a" * 32, time.monotonic()) as trace:
        [result] = call(handler)
        assert result.error_code == "STT_FAILED"
        assert trace.fields["cause_type"] == "ClientResponseError"
        assert trace.fields["upstream_status"] == 503
        trace.fields["error_code"] = result.error_code
    assert "secret payload" not in caplog.text
    assert "PP45 " in caplog.text
