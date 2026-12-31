"""X-vector가 내보낸 24 kHz PCM을 합성 요청마다 독립적으로 처리한다."""

import asyncio
import logging
import math
from collections.abc import AsyncIterator, Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial

import numpy as np

from interpretation.stages.prosody.analysis import (
    FRAME,
    MAX_SHIFT,
    OUTPUT_HZ,
    Prosody,
    fundamentals,
)

logger = logging.getLogger(__name__)
_BLOCK = OUTPUT_HZ // 50
# 합성 조각은 언어마다 별도 처리한다. 한꺼번에 와도 기본 실행기에 작업이 밀리지 않게 한다.
_PROCESSORS = ThreadPoolExecutor(max_workers=2, thread_name_prefix="clone-pcm")
_CHUNK_TIMEOUT = 0.080
try:
    from pylibrb import Option, RubberBandStretcher
except (ImportError, OSError):
    RubberBandStretcher = None
else:
    # 시간축과 피치를 독립적으로 바꾸고 포먼트는 보존한다. 조각마다 새로 시작하지 않는다.
    _OPTIONS = (
        Option.PROCESS_REALTIME
        | Option.THREADING_NEVER
        | Option.WINDOW_SHORT
        | Option.FORMANT_PRESERVED
        | Option.ENGINE_FINER
        | 0x04000000  # Rubber Band의 PitchHighConsistency. 바인딩에 이 이름은 없다.
    )


class _Start:
    """번역음의 시작 부분만 측정한다. 전체 억양을 올리거나 내릴 양을 한 번 정한다."""

    def __init__(self) -> None:
        self.audio = bytearray()
        self.frames = 0
        self.voiced: list[float] = []
        self.window = np.zeros(16 * FRAME)

    def feed(self, pcm: bytes) -> bool:
        self.audio.extend(pcm)
        # 유성 프레임 6개 또는 320ms에 도달하면 보정 폭을 고정한다.
        end = min(16, len(self.audio) // (2 * _BLOCK))
        if end == self.frames:
            return False
        block = np.frombuffer(
            self.audio, "<i2", (end - self.frames) * _BLOCK, 2 * self.frames * _BLOCK
        )
        samples = block.astype(np.float64) / 32768
        curr = self.window[self.frames * FRAME : end * FRAME]
        curr[::2] = samples[::3]
        curr[1::2] = (samples[1::3] + samples[2::3]) * 0.5
        start = max(self.frames, 1)
        self.frames = end
        if end > start:
            windows = np.lib.stride_tricks.sliding_window_view(self.window, 2 * FRAME)[::FRAME]
            new = windows[start - 1 : end - 1]
            reliable = new[:, FRAME:].var(axis=1) > 0.012**2
            self.voiced.extend(fundamentals(new[reliable])[: 6 - len(self.voiced)].tolist())
        return len(self.voiced) >= 6 or end >= 16

    def adjustment(self, source: Prosody) -> float:
        if len(self.voiced) < 6:
            return 0.0
        shift = 4.8 * math.log2(source.median_hz / float(np.median(self.voiced)))
        return min(MAX_SHIFT, max(-MAX_SHIFT, shift))


class _Stream:
    def __init__(self, source: Prosody, shift: float) -> None:
        self.source = source
        self.power = 10 ** (source.gain_db / 20)
        self.pending = bytearray()
        self.samples = self.sent = 0
        self.state = RubberBandStretcher(
            OUTPUT_HZ, 1, _OPTIONS, 1 / source.speed, 2 ** (shift / 12)
        )
        pad = self.state.get_preferred_start_pad()
        self.skip = self.state.get_start_delay()
        self.state.set_max_process_size(max(_BLOCK, pad))
        self.state.process(np.zeros((1, pad), dtype="f"), False)

    def _retrieve(self) -> np.ndarray:
        result = self.state.retrieve_available()[0]
        skip = min(self.skip, len(result))
        self.skip -= skip
        return result[skip:]

    def feed(self, pcm: bytes, *, final: bool = False) -> bytes:
        self.pending.extend(pcm)
        total = len(self.pending) // 2
        end = total if final else total - total % _BLOCK
        data = np.frombuffer(self.pending, dtype="<i2", count=end).astype("f") / 32768
        del self.pending[: end * 2]
        if not end and not final:
            return b""
        out = []
        # 20ms 단위의 처리 순서를 유지하고 출력은 최대 160ms씩 묶어 가져온다.
        for i in range(0, end, _BLOCK):
            block = data[i : i + _BLOCK]
            self.state.process(block.reshape(1, -1), False)
            self.samples += len(block)
            if (i + _BLOCK) % (8 * _BLOCK) == 0 and i + _BLOCK < end:
                out.append(self._retrieve())
        if final:
            # 마감이 확정된 뒤에만 지연된 끝소리를 꺼낸다. 취소된 문장은 비운다.
            self.state.process(np.zeros((1, _BLOCK), dtype="f"), True)
        signal = self._retrieve()
        if out:
            signal = np.concatenate([*out, signal])
        if final:
            signal = signal[: max(0, round(self.samples / self.source.speed) - self.sent)]
        self.sent += len(signal)
        signal *= self.power
        # 큰 모음에서 파형 꼭대기가 평평하게 잘리지 않도록 최상단만 부드럽게 압축한다.
        peaks = np.abs(signal) > 0.8
        top = signal[peaks]
        signal[peaks] = np.sign(top) * (0.8 + 0.18 * np.tanh((np.abs(top) - 0.8) / 0.18))
        return np.rint(signal * 32767).astype("<i2").tobytes()


class _Correction:
    """측정, 초기화, 변환을 조각당 한 번의 스레드 호출로 처리한다."""

    def __init__(self, source: Prosody) -> None:
        self.source = source
        self.start = _Start()
        self.stream: _Stream | None = None

    def feed(self, pcm: bytes) -> tuple[bytes, int]:
        if self.stream is None:
            if not self.start.feed(pcm):
                return b"", 0
            self.stream = _Stream(self.source, self.start.adjustment(self.source))
            pcm = bytes(self.start.audio)
            self.start.audio.clear()
        data = self.stream.feed(pcm)
        position = round(self.stream.sent * self.source.speed) * 2
        return data, position

    def flush(self) -> bytes:
        if self.stream is None:
            return bytes(self.start.audio)
        return self.stream.feed(b"", final=True)


async def _process[T](work: Callable[[], T]) -> T:
    async with asyncio.timeout(_CHUNK_TIMEOUT):
        return await asyncio.get_running_loop().run_in_executor(_PROCESSORS, work)


def _resume(audio: bytearray, last: int | None) -> bytes:
    # 보정과 원본의 위상이 어긋나도 경계에서 튀지 않도록 3ms만 이어 붙인다.
    count = min(len(audio) // 2, OUTPUT_HZ * 3 // 1000)
    if last is not None and count:
        first = np.frombuffer(audio, "<i2", count=count)
        fade = np.linspace(0, 1, count)
        first[:] = np.rint(last * (1 - fade) + first * fade)
    return bytes(audio)


async def correct(
    chunks: AsyncIterator[bytes],
    analysis: asyncio.Future[Prosody | None] | None,
    processed: Callable[[int], None] | None = None,
) -> AsyncIterator[bytes | None]:
    """첫 조각이 도착할 때만 보정 여부를 정한다. 빈 출력도 철회를 확인하는 시점이다."""
    correction = None
    # 보정기 내부에 남아 있을 수 있는 합성음만 유지해 도중에 실패해도 끝소리를 지킨다.
    unsent = bytearray()
    consumed = 0
    last = None
    async for chunk in chunks:
        if analysis is not None:
            if analysis.done() and not analysis.cancelled() and not analysis.exception():
                source = analysis.result()
                if source is not None and RubberBandStretcher:
                    correction = _Correction(source)
            analysis = None
        if correction is None:
            yield chunk
            continue
        unsent.extend(chunk)
        if processed is not None:
            processed(len(chunk))
        try:
            data, position = await _process(partial(correction.feed, chunk))
            del unsent[: position - consumed]
            consumed = position
            if data:
                last = int.from_bytes(data[-2:], "little", signed=True)
        except Exception:  # noqa: BLE001 - 네이티브 보정기의 오류는 해당 발화에만 격리한다.
            # 합성한 내용은 그대로 이어간다. 이미 낸 조각을 재생하거나 합성을 반복하지 않는다.
            logger.warning("운율 보정을 중단하고 기존 복제음으로 이어갑니다.")
            if processed:
                processed(0)
            data = _resume(unsent, last)
            unsent.clear()
            correction = None
        yield data or None
    if correction:
        try:
            tail = await _process(correction.flush)
        except Exception:  # noqa: BLE001 - 끝소리도 남은 PCM으로 복구한다.
            logger.warning("운율 보정의 끝소리를 기존 복제음으로 이어갑니다.")
            if processed:
                processed(0)
            tail = _resume(unsent, last)
        if tail:
            yield tail
