"""단계별 처리 시각은 같은 워커의 단조 시계에서 발화 종료를 기준으로 잰다."""

import asyncio
import json
import logging
import re
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime

logger = logging.getLogger(__name__)
type Value = str | int | None


@dataclass
class Trace:
    start: float
    fields: dict[str, Value] = field(default_factory=dict)

    def mark(self, name: str) -> None:
        self.fields[name] = round((time.monotonic() - self.start) * 1000)

    def write(self) -> None:
        try:
            logger.info("PP45 %s", json.dumps(self.fields, separators=(",", ":")))
        except Exception:  # noqa: BLE001 - 로그 출력 장애가 통역 처리로 전파되지 않게 한다.
            return


current: ContextVar[Trace | None] = ContextVar("current", default=None)


@contextmanager
def recording(event: str, uid: str, start: float, **fields: Value) -> Iterator[Trace]:
    safe_id = uid if re.fullmatch(r"u_[a-f0-9]{32}", uid) else None
    trace = Trace(
        start,
        dict(
            event=event, utterance_id=safe_id, timestamp_utc=datetime.now(UTC).isoformat(), **fields
        ),
    )
    token = current.set(trace)
    try:
        yield trace
    except asyncio.CancelledError:
        trace.fields["outcome"] = "cancelled"
        raise
    except Exception:
        trace.fields["outcome"] = "failed"
        raise
    finally:
        current.reset(token)
        trace.write()


def origin() -> float:
    trace = current.get()
    return trace.start if trace else time.monotonic()
