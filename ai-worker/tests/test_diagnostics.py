import asyncio
import logging
import time

import pytest

from interpretation.diagnostics import current, recording


def test_parallel(caplog: pytest.LogCaptureFixture) -> None:
    """동시 언어의 측정값이 섞이지 않고 허용하지 않은 식별자는 기록하지 않는다."""

    async def one(lang: str) -> None:
        with recording("synthesis", "secret", time.monotonic(), target_lang=lang) as trace:
            await asyncio.sleep(0)
            assert current.get() is trace
            trace.mark("tts_ready_at_ms")

    async def run() -> None:
        await asyncio.gather(one("en"), one("ja"))
        assert current.get() is None

    with caplog.at_level(logging.INFO):
        asyncio.run(run())
    assert "secret" not in caplog.text
    assert caplog.text.count("tts_ready_at_ms") == 2


@pytest.mark.parametrize("expired", [True, False])
def test_발화_전체_마감과_인식_시간_초과를_구분한다(expired: bool) -> None:
    from types import SimpleNamespace

    from interpretation.worker import Interpreter

    async def run() -> None:
        worker = SimpleNamespace(
            _limit_seconds=1,
            _stt_config=SimpleNamespace(timeout_ms=300),
            _log_failure=lambda *_: None,
        )
        uid = "u_" + "a" * 32
        start = time.monotonic() - (2 if expired else 0)
        utterance = SimpleNamespace(utterance_id=uid, ended_at=start)
        with recording("utterance", uid, start) as trace:
            assert (
                await Interpreter._run_stage(
                    worker,
                    "stt",
                    utterance,
                    asyncio.sleep(0, SimpleNamespace(error_code="STT_TIMEOUT")),
                )
                is None
            )
        assert trace.fields["failed_stage"] == "stt"
        assert trace.fields["error_code"] == "STT_TIMEOUT"
        assert trace.fields["stage_timeout_ms"] == 300
        assert trace.fields["timeout_scope"] == ("overall" if expired else "stage")

    asyncio.run(run())
