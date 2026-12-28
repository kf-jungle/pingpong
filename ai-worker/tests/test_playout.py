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
    output = LiveKitOutput({"p_2": source, "p_3": other})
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
        asyncio.run(LiveKitOutput({"p_2": source})("p_2", REQUEST, b"\x01\x00"))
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
