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
