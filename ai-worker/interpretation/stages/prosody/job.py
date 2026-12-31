"""권한이 확인된 첫 언어에서만 분석을 시작하고 마지막 언어가 끝나면 버린다."""

import asyncio
import logging
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Event

from interpretation.stages.prosody.analysis import Prosody, analyse
from interpretation.stages.prosody.stream import RubberBandStretcher

logger = logging.getLogger(__name__)
# 동시에 끝난 발화는 한 방의 최대 인원까지만 받는다. 대기 중에도 합성은 바로 진행한다.
# 네트워크와 음성 송출이 쓰는 기본 실행기를 점유하지 않는다.
_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix="prosody")
_SLOTS = BoundedSemaphore(10)


class Analysis:
    def __init__(self, audio: bytes, text: str, lang: str) -> None:
        self._stop = Event()
        self._input: tuple[bytes, str, str] | None = (audio, text, lang)
        self.revoked = False
        self._task: asyncio.Future[Prosody | None] | None = None

    def start(self) -> asyncio.Future[Prosody | None] | None:
        if self._stop.is_set() or RubberBandStretcher is None:
            return None
        if self._task is not None:
            return self._task
        slots = _SLOTS
        if not slots.acquire(blocking=False):
            self.cancel()
            return None
        try:
            running = _POOL.submit(self._measure)
        except RuntimeError:
            slots.release()
            self.cancel()
            return None
        # asyncio의 취소와 실제 스레드 종료는 다를 수 있다. 실행이 끝나야 자리를 돌려준다.
        running.add_done_callback(lambda _: slots.release())
        self._task = asyncio.wrap_future(running)
        return self._task

    def _measure(self) -> Prosody | None:
        inputs, self._input = self._input, None
        if inputs is None or self._stop.is_set():
            return None
        try:
            return analyse(*inputs, self._stop)
        except Exception:  # noqa: BLE001 - 선택 기능의 오류가 통화나 다른 언어로 전파되면 안 된다.
            logger.warning("운율 분석을 건너뜁니다.")
            return None

    def revoke(self) -> None:
        self.revoked = True
        self.cancel()

    def cancel(self) -> None:
        self._stop.set()
        self._input = None
        if self._task:
            self._task.cancel()
