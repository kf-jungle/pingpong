import asyncio
import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import Mock

import pytest
from livekit import rtc

from interpretation.playback_report import PlaybackReport
from interpretation.playout import LiveKitOutput
from interpretation.stages.tts import TtsRequest, TtsResult

STAGES = Path(__file__).resolve().parents[2] / "contracts/stages"
REQUEST = TtsRequest(**json.loads((STAGES / "tts.request.json").read_text()))
RESULT = TtsResult(**json.loads((STAGES / "tts.result.json").read_text()))


def test_송출은_청자_트랙에만_20ms씩_마지막까지_보낸다() -> None:
    source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
    other = Mock(spec=rtc.AudioSource)
    output = LiveKitOutput({("p_2", "p_1"): source, ("p_3", "p_1"): other})
    pcm = b"\x10\x01" * 481
    asyncio.run(output("p_2", REQUEST, pcm))
    frames = [call.args[0] for call in source.capture_frame.await_args_list]
    assert [frame.samples_per_channel for frame in frames] == [480, 480]
    assert b"".join(bytes(frame.data) for frame in frames) == pcm.ljust(1920, b"\0")
    source.wait_for_playout.assert_awaited_once()
    source.clear_queue.assert_not_called()
    other.capture_frame.assert_not_called()


def test_재생_도중_취소하면_버퍼를_비우고_취소를_전달한다() -> None:
    source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
    source.capture_frame.side_effect = asyncio.CancelledError
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(LiveKitOutput({("p_2", "p_1"): source})("p_2", REQUEST, b"\x01\x00"))
    source.clear_queue.assert_called_once()


def test_청자별_첫_유효_기기_보고만_기록하고_미재생과_무응답을_구분한다() -> None:
    report = PlaybackReport(REQUEST.utterance_id, "en", frozenset({"p_2", "p_3", "p_4"}))
    report.synthesized(REQUEST, replace(RESULT, utterance_id="other"))
    assert report.status("p_2") == "pending"
    report.synthesized(REQUEST, RESULT)
    assert report.synthesis_ended_at is not None
    first = datetime.now(UTC)
    report.device_result("p_2", "other", played_at=first)
    report.device_result("p_2", REQUEST.utterance_id, played_at=first.replace(tzinfo=None))
    assert report.status("p_2") == "unconfirmed"
    report.device_result("p_2", REQUEST.utterance_id, played_at=first)
    report.device_result("p_2", REQUEST.utterance_id, played_at=first + timedelta(seconds=2))
    report.device_result("p_3", REQUEST.utterance_id, played_at=None)
    assert report.played_at == {"p_2": first}
    assert report.status("p_2") == "played"
    assert report.status("p_3") == "not_played"
    assert report.status("p_4") == "unconfirmed"


def test_합성_시간초과는_재생_보고_누락에_포함하지_않는다() -> None:
    report = PlaybackReport(REQUEST.utterance_id, "en", frozenset({"p_2"}))
    report.synthesized(REQUEST, replace(RESULT, error_code="TTS_TIMEOUT", sample_rate_hz=None))
    report.device_result("p_2", REQUEST.utterance_id, played_at=datetime.now(UTC))
    assert report.status("p_2") == "tts_failed"
    assert not report.played_at


def test_동시_화자는_한_프레임에_섞고_짧은_말이_끝나도_긴_말을_끝까지_보낸다() -> None:
    async def run() -> None:
        source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
        output = LiveKitOutput({("p_2", "p_1"): source, ("p_2", "p_3"): source})
        other = replace(REQUEST, participant_id="p_3", sequence=2)
        first = b"\xff\x7f" * 480
        second = b"\x00\x40" * 480
        await asyncio.gather(output("p_2", REQUEST, first), output("p_2", other, second * 2))
        frames = [bytes(item.args[0].data) for item in source.capture_frame.await_args_list]
        assert frames == [first, second]
        source.wait_for_playout.assert_awaited_once()
        source.clear_queue.assert_not_called()

    asyncio.run(run())


def test_겹친_두_화자의_말은_트랙마다_그대로_나가_섞이지_않는다() -> None:
    async def run() -> None:
        sources = {
            ("p_2", speaker): Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
            for speaker in ("p_1", "p_3")
        }
        output = LiveKitOutput(sources)
        speech = {"p_1": b"\xff\x7f" * 480, "p_3": b"\x00\x40" * 480}
        await asyncio.gather(
            *(
                output("p_2", replace(REQUEST, participant_id=speaker), pcm)
                for speaker, pcm in speech.items()
            )
        )
        for speaker, pcm in speech.items():
            [call] = sources["p_2", speaker].capture_frame.await_args_list
            assert bytes(call.args[0].data) == pcm

    asyncio.run(run())


def test_한_화자만_취소하면_다른_화자의_프레임과_버퍼는_유지한다() -> None:
    async def run() -> None:
        source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
        output = LiveKitOutput({("p_2", "p_1"): source, ("p_2", "p_3"): source})
        started, release = asyncio.Event(), asyncio.Event()

        async def capture(frame: rtc.AudioFrame) -> None:
            started.set()
            await release.wait()

        source.capture_frame.side_effect = capture
        other = replace(REQUEST, participant_id="p_3", sequence=2)
        pcm = b"\x00\x04" * 480
        one = asyncio.create_task(output("p_2", REQUEST, pcm * 3))
        two = asyncio.create_task(output("p_2", other, pcm * 3))
        await asyncio.wait_for(started.wait(), 1)
        one.cancel()
        with pytest.raises(asyncio.CancelledError):
            await one
        release.set()
        await asyncio.wait_for(two, 1)
        frames = [bytes(item.args[0].data) for item in source.capture_frame.await_args_list]
        assert frames[0] != pcm
        assert frames[1:] == [pcm, pcm]
        source.clear_queue.assert_not_called()

    asyncio.run(run())


def test_재생_도중_합류한_화자는_다음_프레임부터_섞인다() -> None:
    async def run() -> None:
        source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
        output = LiveKitOutput({("p_2", "p_1"): source, ("p_2", "p_3"): source})
        started, release = asyncio.Event(), asyncio.Event()

        async def capture(frame: rtc.AudioFrame) -> None:
            started.set()
            await release.wait()

        source.capture_frame.side_effect = capture
        other = replace(REQUEST, participant_id="p_3", sequence=2)
        pcm = b"\x00\x04" * 480
        first = asyncio.create_task(output("p_2", REQUEST, pcm * 3))
        await asyncio.wait_for(started.wait(), 1)
        second = asyncio.create_task(output("p_2", other, b"\x00\xfc" * 480))
        release.set()
        await asyncio.wait_for(asyncio.gather(first, second), 1)
        frames = [bytes(item.args[0].data) for item in source.capture_frame.await_args_list]
        assert frames == [pcm, bytes(960), pcm]

    asyncio.run(run())


def test_혼합_송출이_실패하면_두_화자에게_알리고_다음_발화는_다시_보낸다() -> None:
    async def run() -> None:
        source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
        output = LiveKitOutput({("p_2", "p_1"): source, ("p_2", "p_3"): source})
        source.capture_frame.side_effect = OSError
        other = replace(REQUEST, participant_id="p_3", sequence=2)
        pcm = b"\x00\x04" * 480
        results = await asyncio.gather(
            output("p_2", REQUEST, pcm), output("p_2", other, pcm), return_exceptions=True
        )
        assert all(isinstance(error, OSError) for error in results)
        source.clear_queue.assert_called_once()
        source.capture_frame.side_effect = None
        await output("p_2", REQUEST, pcm)
        assert source.capture_frame.await_count == 2

    asyncio.run(run())


@pytest.mark.parametrize("fails", [False, True])
def test_첫_프레임은_송출_성공_후에만_기록한다(fails: bool) -> None:
    import time

    from interpretation.diagnostics import recording

    source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
    output = LiveKitOutput({("p_2", "p_1"): source})
    with recording("delivery", "u_" + "a" * 32, time.monotonic()) as trace:
        if fails:
            source.capture_frame.side_effect = RuntimeError("capture failed")
            with pytest.raises(RuntimeError):
                asyncio.run(output("p_2", REQUEST, b"\x01\x00"))
        else:
            asyncio.run(output("p_2", REQUEST, b"\x01\x00"))
        assert "capture_start_at_ms" in trace.fields
        assert ("first_frame_accepted_at_ms" in trace.fields) is not fails


def test_진단_출력이_실패해도_송출_결과와_다음_발화를_유지한다(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import time

    from interpretation import diagnostics

    log = Mock(side_effect=OSError("log unavailable"))
    monkeypatch.setattr(diagnostics.logger, "info", log)
    monkeypatch.setattr(diagnostics.logger, "warning", log)
    source = Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1)
    output = LiveKitOutput({("p_2", "p_1"): source})

    async def send() -> None:
        with diagnostics.recording("delivery", "u_" + "a" * 32, time.monotonic()):
            await output("p_2", REQUEST, b"\x01\x00" * 480)

    async def run() -> None:
        await send()
        source.capture_frame.side_effect = RuntimeError("capture failed")
        with pytest.raises(RuntimeError, match="capture failed"):
            await send()
        assert diagnostics.current.get() is None
        source.capture_frame.side_effect = None
        await send()
        assert diagnostics.current.get() is None

    asyncio.run(run())
    assert log.call_count == 3
    assert source.capture_frame.await_count == 3
    assert source.wait_for_playout.await_count == 2
