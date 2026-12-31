"""실제 녹음 없이 음역 경계, 조각 처리, 화자와 권한 분리를 재현한다."""

import asyncio
import time
from collections.abc import AsyncIterator
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

import numpy as np
import pytest
from test_config import ENV
from test_voice_clone import REQUEST, TOKEN
from test_worker_recovery import _call, _settle

from interpretation.config import load_settings
from interpretation.stages.prosody.analysis import Prosody, analyse
from interpretation.stages.prosody.job import Analysis
from interpretation.stages.prosody.stream import (
    RubberBandStretcher,
    _resume,
    _Start,
    _Stream,
    correct,
)
from interpretation.stages.tts import PLAYABLE_BYTES, PlaybackInput
from interpretation.stages.voice_clone import VoiceClones


def tone(hz: int, rate: int = 16000, amp: float = 0.15, length: float = 1) -> bytes:
    phase = np.arange(int(rate * length)) * (2 * np.pi * hz / rate)
    return np.rint((np.sin(phase) + 0.2 * np.sin(2 * phase)) * amp * 32767).astype("<i2").tobytes()


def test_기본은_켬이고_끄면_보정하지_않는다() -> None:
    assert load_settings(ENV).voice_clone_prosody
    assert not load_settings({**ENV, "VOICE_CLONE_PROSODY": "false"}).voice_clone_prosody
    with pytest.raises(RuntimeError):
        load_settings({**ENV, "VOICE_CLONE_PROSODY": "auto"})


@pytest.mark.parametrize("hz", [75, 85, 110, 155, 220, 310, 330, 440, 464, 534, 600, 635, 640])
def test_높은_기본주파수를_옥타브_아래로_접지_않는다(hz: int) -> None:
    value = analyse(tone(hz), "가나다라마", "ko")
    assert value and value.median_hz == pytest.approx(hz, abs=0.6)
    assert not hasattr(value, "contour")


@pytest.mark.parametrize(
    "pcm",
    [
        b"",
        bytes(32000),
        tone(464, length=0.06),
        tone(464, amp=0.003),
        tone(105)[:-1],
        tone(60),
        tone(700),
        tone(950),
        b"\xff\x11" * 16000,
        np.random.default_rng(31).integers(-8000, 8001, 16000, dtype="<i2").tobytes(),
    ],
    ids=["empty", "silence", "short", "quiet", "odd", "low", "high", "higher", "dc", "noise"],
)
def test_불확실한_입력은_원래_복제음으로_둔다(pcm: bytes) -> None:
    assert analyse(pcm, "가나다라", "ko") is None


def test_변화의_방향과_상한() -> None:
    rising = b"".join(tone(hz, amp=0.6, length=0.25) for hz in (120, 170, 440, 550))
    up = analyse(rising, "가나다라마바사아자차", "ko")
    down = analyse(tone(150, amp=0.04, length=2), "가나다", "ko")
    assert up and 75 <= up.median_hz <= 640
    assert (up.speed, up.gain_db) == (1.1, 2.5)
    assert down and (down.speed, down.gain_db) == (0.9, -2.5)


async def pieces(data: bytes, size: int = 3840) -> AsyncIterator[bytes]:
    for i in range(0, len(data), size):
        yield data[i : i + size]


async def done(value: Prosody | None) -> asyncio.Task[Prosody | None]:
    task = asyncio.create_task(asyncio.sleep(0, result=value))
    await task
    return task


def test_분석이_늦거나_라이브러리가_없으면_도중에_모드를_바꾸지_않는다() -> None:
    async def run() -> None:
        raw = tone(180, 24000)
        with patch("interpretation.stages.prosody.stream.RubberBandStretcher", None):
            plan = await done(analyse(tone(464), "가나다라", "ko"))
            assert b"".join([x async for x in correct(pieces(raw), plan)]) == raw
        gate = asyncio.Event()

        async def late() -> Prosody | None:
            await gate.wait()
            return analyse(tone(420), "가나다라", "ko")

        analysis = asyncio.create_task(late())
        stream = correct(pieces(raw), analysis)
        first = await asyncio.wait_for(anext(stream), timeout=1)
        gate.set()
        await analysis
        assert first + b"".join([x async for x in stream]) == raw

    asyncio.run(run())


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
def test_동시_화자별_피치_속도_이득과_잘린_마지막_프레임() -> None:
    async def convert(hz: int, speed: float, gain: float, size: int) -> bytes:
        plan = await done(Prosody(hz, speed, gain))
        pcm = tone(410, 24000, amp=0.2, length=1.433)
        stream = correct(pieces(pcm, size), plan)
        data = [part async for part in stream if part]
        assert len(data) > 1 and all(len(x) % 2 == 0 for x in data)
        assert len(b"".join(data)) // 2 == pytest.approx(len(pcm) / 2 / speed, abs=2)
        return b"".join(data)

    async def run() -> None:
        high, low, same = await asyncio.gather(
            convert(600, 0.9, 2.5, 3840), convert(240, 1.1, -2.5, 2746), convert(410, 1, 0, 3840)
        )

        def stats(data: bytes) -> tuple[float, float]:
            signal = np.frombuffer(data, "<i2")[10000:28000].astype(float)
            # 보존된 포먼트로 2차 배음이 더 클 수 있다. 파형이 처음 반복되는 지점을 잰다.
            periods = np.arange(30, 150)
            corr = np.correlate(signal[:8342], signal[:8192], "valid")
            peaks = periods[
                (corr[periods] > 0.8 * corr[0])
                & (corr[periods] > corr[periods - 1])
                & (corr[periods] > corr[periods + 1])
            ]
            return 24000 / peaks[0], np.std(signal)

        a, b, c = map(stats, (high, low, same))
        assert 440 < a[0] < 480 and 345 < b[0] < 380 and abs(c[0] - 410) < 4
        assert a[1] > c[1] > b[1] > 0
        assert high == await convert(600, 0.9, 2.5, 1854)

    asyncio.run(run())


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
def test_다른_화자나_샘플에는_미적용하고_마지막_조각도_철회를_확인한다() -> None:
    async def run() -> None:
        raw = tone(390, 24000, length=0.18)
        client = VoiceClones("r", Mock(), "", TOKEN, speech=Mock())
        client._reference = AsyncMock(return_value="pp_test")
        client.speech.clone.side_effect = lambda *a, **kw: pieces(raw, len(raw))
        client.analyses["p_1", "vs_123", 1] = Mock(
            revoked=False, start=Mock(return_value=await done(analyse(tone(540), "가나다라", "ko")))
        )
        client.ready_ids = AsyncMock(return_value={"ok"})
        for req in [
            replace(REQUEST, participant_id="p_2"),
            replace(REQUEST, sequence=2),
            replace(REQUEST, voice_sample_id="new"),
        ]:
            output = []
            await client._clone(
                req, req.voice_sample_id, output.append, on_stream_open=lambda: None
            )
            assert output == [raw]
        client.ready_ids = AsyncMock(side_effect=[{"vs_123"}, set()])
        output = []
        with pytest.raises(ValueError):
            await client._clone(REQUEST, "vs_123", output.append, on_stream_open=lambda: None)
        assert len(output) == 1 and 0 < len(output[0]) < len(raw)
        assert client.ready_ids.await_count == 2

    asyncio.run(run())


@pytest.mark.parametrize(
    "enabled,allowed,revoked",
    [(True, True, False), (True, False, False), (False, True, False), (True, True, True)],
)
def test_워커는_여러_언어에_한_번만_분석하고_발화_끝에_지운다(
    enabled: bool, allowed: bool, revoked: bool
) -> None:
    async def run() -> None:
        async with _call() as (app, _):
            app._prosody_enabled = enabled
            people = dict(app._state.participants)
            people["speaker"] = replace(
                people["speaker"], voice_clone_on=allowed, voice_sample_id="sample"
            )
            people["two"] = replace(people["two"], listen_lang="ja")
            app._set_state(replace(app._state, participants=people, version=2))
            await _settle(app)
            utterance = app._begin("speaker")
            assert utterance
            utterance.ended_at = time.monotonic()
            if revoked:
                people = {**people, "speaker": replace(people["speaker"], voice_sample_id=None)}
                app._set_state(replace(app._state, participants=people, version=3))
                await _settle(app)
            tasks = []

            async def record(*args: object) -> None:
                for job in app._clones.analyses.values():
                    task = job.start()
                    tasks.append(task)
                    result = await task
                    assert result and abs(result.median_hz - 464) < 1

            with (
                patch.object(app, "_speak", side_effect=record) as speak,
                patch.object(
                    app, "_recognize", return_value=Mock(text="가나다라마", is_cancel=False)
                ),
                patch("interpretation.stages.prosody.job.analyse", side_effect=analyse) as analyser,
                patch("interpretation.stages.prosody.job.RubberBandStretcher", Mock()),
            ):
                await app._interpret(utterance, 1, tone(464))
                assert speak.await_count == 2
                assert analyser.call_count == int(enabled and allowed and not revoked)
            assert not app._clones.analyses
            if enabled and allowed and not revoked:
                assert len(tasks) == 2 and tasks[0] is tasks[1]

    asyncio.run(run())


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
def test_복제_도중_취소하면_끝소리를_내보내지_않는다() -> None:
    async def run() -> None:
        suspended = asyncio.Event()
        closed = asyncio.Event()

        async def pause() -> AsyncIterator[bytes]:
            try:
                yield tone(420, 24000, length=0.14)
                suspended.set()
                await asyncio.Event().wait()
            finally:
                closed.set()

        client = VoiceClones("r", Mock(), "", TOKEN, speech=Mock())
        client._reference = AsyncMock(return_value="pp_test")
        client.ready_ids = AsyncMock(return_value={"vs_123"})
        client.speech.clone.return_value = pause()
        client.analyses["p_1", "vs_123", 1] = Mock(
            revoked=False, start=Mock(return_value=await done(analyse(tone(520), "가나다라", "ko")))
        )
        output = []
        task = asyncio.create_task(
            client._clone(REQUEST, "vs_123", output.append, on_stream_open=lambda: None)
        )
        await asyncio.wait_for(suspended.wait(), timeout=1)
        assert len(output) == 1
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert closed.is_set() and len(output) == 1
        client.ready_ids.assert_awaited_once()

    asyncio.run(run())


@pytest.mark.parametrize("start,stop", [(280, 560), (320, 640), (640, 360)])
def test_고음의_상승과_하강에서_대표_높이를_추정한다(start: int, stop: int) -> None:
    phase = np.cumsum(np.linspace(start, stop, 16000) * (2 * np.pi / 16000))
    noise = np.random.default_rng(617).normal(0, 0.08, 16000)
    wave = np.sin(phase) + 0.3 * np.sin(phase * 2) + 0.15 * np.cos(phase * 3) + noise
    source = analyse((wave * 4800).astype("<i2").tobytes(), "가나다라마", "ko")
    assert source and abs(source.median_hz - (start + stop) * 0.5) < 5
    assert not hasattr(source, "contour")


def test_원문_높낮이_순서가_반대여도_대표값이_같으면_번역음의_보정량은_같다() -> None:
    low = tone(240, length=0.5)
    high = tone(480, length=0.5)
    up = analyse(low + high, "가나다라마", "ko")
    down = analyse(high + low, "가나다라마", "ko")
    assert up and down
    assert abs(up.median_hz - down.median_hz) < 1
    assert abs(up.gain_db - down.gain_db) < 0.001 and up.speed == down.speed
    start = _Start()
    assert start.feed(tone(345, 24000, length=0.32))
    assert abs(start.adjustment(up) - start.adjustment(down)) < 0.025


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
def test_번역음의_중간_강세와_문장_끝_상승을_그대로_둔다() -> None:
    async def run() -> None:
        base = (200, 300, 190, 260)
        pcm = b"".join(tone(hz, 24000, length=0.4) for hz in base)
        source = Prosody(230, 1.0, 0.0)
        plan = await done(source)
        audio = b"".join([buf async for buf in correct(pieces(pcm, 3012), plan) if buf])
        samples = np.frombuffer(audio, "<i2")
        shifts = []
        for i, hz in enumerate(base):
            group = samples[9600 * i + 2800 : 9600 * i + 7600]
            spectrum = abs(np.fft.rfft(group * np.hanning(len(group)), n=24000))
            measured = int(np.argmax(spectrum[:400]))
            shifts.append(12 * np.log2(measured / hz))
        assert np.ptp(shifts) < 0.22
        assert 0.6 < np.mean(shifts) < 1.3

    asyncio.run(run())


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
def test_첫_조각을_모으는_중에도_복제_철회가_오면_보관한_소리를_버린다() -> None:
    async def run() -> None:
        client = VoiceClones("r", Mock(), "", TOKEN, speech=Mock())
        client._reference = AsyncMock(return_value="pp_test")
        client.ready_ids = AsyncMock(side_effect=[{"vs_123"}, set()])
        client.speech.clone.return_value = pieces(tone(360, 24000, length=0.6), size=1920)
        client.analyses["p_1", "vs_123", 1] = Mock(
            revoked=False, start=Mock(return_value=await done(Prosody(464, 1.0, 0.0)))
        )
        output = []
        with pytest.raises(ValueError):
            await client._clone(REQUEST, "vs_123", output.append, on_stream_open=lambda: None)
        assert output == []
        assert client.ready_ids.await_count == 2

    asyncio.run(run())


def test_소리_크기는_직류와_양끝_무음을_빼고_모르는_언어는_속도를_유지한다() -> None:
    source = tone(200, amp=0.08)
    signal = np.frombuffer(source, "<i2") + 2060
    pcm = bytes(6400) + signal.tobytes() + bytes(3200)
    normal = analyse(pcm, "가나다라마", "ko")
    assert normal and normal.rms == pytest.approx(np.std(signal) / 32768, abs=1e-6)
    assert normal.syllables_per_second == 5
    for text, language in [("가나다라마", "xx"), ("1234", "ko"), ("", "en")]:
        value = analyse(pcm, text, language)
        assert value and value.speed == 1 and value.syllables_per_second is None


def test_보정음의_입력량과_출력량과_전송_속도가_충분할_때만_먼저_재생한다() -> None:
    received = []
    play = PlaybackInput(lambda chunk: received.append(chunk) is None)
    assert play(b"audio") and received == [b"audio"]
    assert not play.ready(47_998, 0)
    play.processed(2200)
    assert not play.ready(1000, 1.0)
    assert not play.ready(40_320, 1.3)
    play.processed(PLAYABLE_BYTES - 2200)
    assert not play.ready(40_318, 1.4)
    assert play.ready(40_320, 1.5)
    assert not play.ready(46_000, 2.0)
    assert play.ready(48_000, 3.0)
    play.processed(0)
    assert not play.ready(42_000, 3.1)
    assert play.ready(48_000, 3.5)


def test_분석_실패와_작업_포화는_다음_발화를_막지_않고_원문을_기록하지_않는다(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def run() -> None:
        with patch("interpretation.stages.prosody.job.RubberBandStretcher", Mock()):
            for failure in ("full", "error", "next"):
                job = Analysis(tone(530), "비공개테스트", "ko")
                with (
                    patch("interpretation.stages.prosody.job._SLOTS") as slots,
                    patch("interpretation.stages.prosody.job.analyse", wraps=analyse) as detect,
                ):
                    slots.acquire.return_value = failure != "full"
                    if failure == "error":
                        detect.side_effect = ValueError("비공개테스트")
                    task = job.start()
                    assert task is job.start()
                    assert (task is None) == (failure == "full")
                    result = await asyncio.wait_for(task, 1) if task else None
                    assert (result is not None) == (failure == "next")
                    assert detect.call_count == slots.release.call_count == int(failure != "full")
                    assert job._input is None
                    job.cancel()
                    assert job.start() is None

    asyncio.run(run())
    assert "비공개테스트" not in caplog.text


def test_분석_중_철회하면_진행_중인_창부터_멈춘다() -> None:
    async def run() -> None:
        job = Analysis(tone(530, length=5), "가나다라마", "ko")
        loop = asyncio.get_running_loop()
        began = asyncio.Event()
        stopped = asyncio.Event()

        def detect(_: np.ndarray) -> np.ndarray:
            loop.call_soon_threadsafe(began.set)
            if job._stop.wait(1):
                loop.call_soon_threadsafe(stopped.set)
            return np.array([530.0])

        with (
            patch("interpretation.stages.prosody.job.RubberBandStretcher", Mock()),
            patch("interpretation.stages.prosody.analysis.fundamentals", side_effect=detect) as f,
        ):
            task = job.start()
            await asyncio.wait_for(began.wait(), 1)
            job.revoke()
            with pytest.raises(asyncio.CancelledError):
                await task
            await asyncio.wait_for(stopped.wait(), 1)
            assert job.revoked and not job.start()
            f.assert_called_once()

    asyncio.run(run())


@pytest.mark.skipif(not RubberBandStretcher, reason="pylibrb 미지원 플랫폼")
@pytest.mark.parametrize("failure", ["detect", "create", "process", "final"])
def test_보정이_중간에_실패해도_남은_복제음을_한_번만_이어간다(
    failure: str, caplog: pytest.LogCaptureFixture
) -> None:
    async def run() -> None:
        plan = await done(Prosody(260, 1.0, 2.5))
        original = tone(190, 24000, length=1.33)
        feed = _Stream.feed
        start = _Start.feed

        def measure(first: _Start, data: bytes) -> bool:
            if failure == "detect" and first.audio:
                raise LookupError("비공개테스트")
            return start(first, data)

        def convert(stream: _Stream, data: bytes, *, final: bool = False) -> bytes:
            if (failure == "final" and final) or (failure == "process" and stream.sent > 5000):
                raise RuntimeError("비공개테스트")
            return feed(stream, data, final=final)

        progress = []
        with (
            patch.object(_Start, "feed", measure),
            patch.object(_Stream, "feed", convert),
            patch(
                "interpretation.stages.prosody.stream.RubberBandStretcher",
                wraps=RubberBandStretcher,
            ) as native,
        ):
            if failure == "create":
                native.side_effect = OSError("비공개테스트")
            result = b"".join(
                [pcm async for pcm in correct(pieces(original, 1930), plan, progress.append) if pcm]
            )
        assert progress[-1] == 0
        assert len(result) == len(original)
        assert result[-480:] == original[-480:]
        if failure in ("detect", "create"):
            assert result == original
        else:
            assert result[:2000] != original[:2000]
        assert "비공개테스트" not in caplog.text

    asyncio.run(run())


def test_열_화자가_한꺼번에_말해도_앞선_분석을_기다리는_동안_합성을_시작한다() -> None:
    from threading import Event

    async def run() -> None:
        jobs = [Analysis(tone(100 + n * 45), "같이 출발하자", "ko") for n in range(11)]
        release = Event()
        entered = asyncio.Event()
        loop = asyncio.get_running_loop()

        def delay(pcm: bytes, text: str, lang: str, stop: Event) -> Prosody | None:
            loop.call_soon_threadsafe(entered.set)
            assert release.wait(3)
            return analyse(pcm, text, lang, stop)

        with (
            patch("interpretation.stages.prosody.job.RubberBandStretcher", Mock()),
            patch("interpretation.stages.prosody.job.analyse", side_effect=delay),
        ):
            try:
                tasks = [job.start() for job in jobs]
                await asyncio.wait_for(entered.wait(), 1)
                assert all(t is not None for t in tasks[:10]) and tasks[-1] is None
                assert all(t is job.start() for job, t in zip(jobs, tasks, strict=True))
                raw = tone(200, 24000)
                result = b"".join([x async for x in correct(pieces(raw), tasks[8]) if x])
                assert result == raw
                jobs[9].revoke()
                await asyncio.sleep(0)
            finally:
                release.set()
            plans = await asyncio.gather(*tasks[:9])
            assert all(
                value and abs(value.median_hz - (100 + n * 45)) < 1 for n, value in enumerate(plans)
            )
            assert tasks[9].cancelled()
            for job in jobs:
                job.cancel()

    asyncio.run(run())


def test_보정기가_멈춰도_복제음은_계속_보낸다() -> None:
    from threading import Event

    async def run() -> None:
        plan = await done(Prosody(180, 1.1, 1))
        raw = tone(250, 24000)
        unblock = Event()
        try:
            with (
                patch("interpretation.stages.prosody.stream.RubberBandStretcher", Mock()),
                patch("interpretation.stages.prosody.stream._CHUNK_TIMEOUT", 0.01),
                patch.object(_Start, "feed", side_effect=lambda _: unblock.wait(3)),
            ):
                async with asyncio.timeout(1):
                    result = b"".join([data async for data in correct(pieces(raw), plan) if data])
                    assert result == raw
        finally:
            unblock.set()

    asyncio.run(run())


def test_한_언어의_철회가_다른_언어의_권한_확인과_겹쳐도_늦게_받은_조각을_버린다() -> None:
    async def run() -> None:
        client = VoiceClones("r", Mock(), "", TOKEN, speech=Mock())
        client._reference = AsyncMock(return_value="pp_test")
        job = Analysis(tone(520), "시간을 확인하자", "ko")
        other = Analysis(tone(110), "다른 참여자", "ko")
        client.analyses["p_1", "vs_123", 1] = job
        client.analyses["p_2", "vs_456", 1] = other
        client.speech.clone.return_value = pieces(tone(200, 24000, length=0.4))

        async def stale(*a: object, **kw: object) -> set[str]:
            client._stop_analysis("p_1", "vs_123")
            return {"vs_123"}

        client.ready_ids = stale
        output = []
        with pytest.raises(ValueError):
            await client._clone(REQUEST, "vs_123", output.append, on_stream_open=lambda: None)
        assert not output and job.revoked and not other.revoked
        other.cancel()

    asyncio.run(run())


def test_보정이_멈추면_마지막_샘플에서_3ms만_부드럽게_이어간다() -> None:
    data = np.full(240, -25000, dtype="<i2").tobytes()
    assert _resume(bytearray(data), None) == data
    assert _resume(bytearray(), 20_000) == b""
    rest = np.frombuffer(_resume(bytearray(data), 20_000), "<i2")
    assert len(rest) == 240 and rest[0] == 20_000
    assert np.max(np.abs(np.diff(rest))) < 650
    assert (rest[71:] == -25_000).all()
