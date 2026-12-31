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

    def mark(self, name: str, at: float | None = None) -> None:
        """`at`은 이미 읽은 `time.monotonic()` 값이다. 같은 순간을 다른 곳에도 적을 때 넘긴다."""
        self.fields[name] = round(((time.monotonic() if at is None else at) - self.start) * 1000)

    def write(self) -> None:
        try:
            log = logger.warning if self.fields.get("error_code") else logger.info
            log("PP45 %s", json.dumps(self.fields, separators=(",", ":")))
        except Exception:  # noqa: BLE001 - 로그 출력 장애가 통역 처리로 전파되지 않게 한다.
            return


current: ContextVar[Trace | None] = ContextVar("current", default=None)


def note_error(exc: Exception, status: int | None = None) -> None:
    """예외 메시지에는 URL, 본문 등이 섞이므로 종류와 HTTP 상태만 기록한다."""
    if trace := current.get():
        trace.fields["cause_type"] = type(exc).__name__
        if status is not None:
            trace.fields["upstream_status"] = status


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
    except Exception as exc:
        note_error(exc)
        trace.fields.update(outcome="failed", error_code=event.upper() + "_FAILED")
        raise
    finally:
        current.reset(token)
        trace.write()


def origin() -> float:
    trace = current.get()
    return trace.start if trace else time.monotonic()
