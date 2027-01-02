"""게임 출력 한 쌍만 받는다. 효과음 처리는 인식·번역·합성을 기다리지 않는다."""

from collections import deque
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from queue import Full
from time import monotonic

import numpy as np
from scipy.signal import resample_poly

from game_audio import STEP
from game_tts import Voice
from interpret import FRAME, RATE, Interpreter, Skip, detector
from receive_queue import ReceiveQueue
from separate import SAMPLE_RATE, StreamingBandit, StreamingDPDF

QUIET = np.zeros((STEP, 2), "f")
Event = Callable[[dict], None]


class Split:
    def __init__(self, model: StreamingDPDF | StreamingBandit) -> None:
        self.model = model
        self.pending: deque[np.ndarray] = deque()
        self.batch: list[np.ndarray] = []

    def push(self, stereo: np.ndarray) -> list[tuple[np.ndarray, np.ndarray]]:
        if stereo.shape != QUIET.shape or not np.isfinite(stereo).all():
            raise ValueError("INPUT")
        self.pending.append(stereo)
        self.batch.append(stereo.mean(axis=1))
        if len(self.batch) * STEP < self.model.size:
            return []
        speech = self.model.process(np.concatenate(self.batch))
        self.batch.clear()
        if speech is None:
            if len(self.pending) > self.model.tail:
                raise ValueError("ALIGNMENT")
            return []
        if speech.shape != (self.model.size,) or not np.isfinite(speech).all():
            raise ValueError("OUTPUT")
        return [(self.pending.popleft(), part) for part in speech.reshape(-1, STEP)]


class Segments:
    """분리음으로 구간을 정하고, 인식할 때만 배경을 일부 복원해 자음 손실을 줄인다."""

    def __init__(self, root: Path) -> None:
        self.vad = detector(root)
        self.prev = np.zeros_like(QUIET)
        self.left = np.zeros_like(QUIET)
        self.count = 0
        self.history: deque[np.ndarray] = deque(maxlen=1400)
        self.buffer = np.empty(0, "f")

    def push(self, stereo: np.ndarray, voice: np.ndarray) -> list[tuple[float, np.ndarray]]:
        current = np.column_stack((voice, stereo.mean(axis=1)))
        # 앞뒤 10ms를 포함해 필터를 적용하고 가운데만 사용한다. 0번은 초기 패딩이다.
        small = resample_poly(np.vstack((self.left, self.prev, current)), 1, 3, axis=0)[160:320]
        self.left, self.prev = self.prev, current
        self.count += 1
        if self.count == 1:
            return []
        self.history.append(small)
        self.buffer = np.concatenate((self.buffer, small[:, 0]))
        if len(self.buffer) < FRAME:
            return []
        self.vad.accept_waveform(self.buffer[:FRAME])
        self.buffer = self.buffer[FRAME:]
        jobs = []
        while not self.vad.empty():
            row = self.vad.front
            end = row.start + len(row.samples)
            offset = (self.count - 1 - len(self.history)) * 160
            begin = max(0, row.start - 2048 - offset)
            part = np.concatenate(self.history)[begin : end - offset]
            self.vad.pop()
            if not len(part):
                continue
            residual = part[:, 1] - part[:, 0]
            # 효과음이 더 크면 재혼합을 억제한다.
            mix = min(0.8, 0.35 * np.linalg.norm(part[:, 0]) / (np.linalg.norm(residual) + 1e-7))
            jobs.append((end / RATE, part[:, 0] + mix * residual))
        return jobs


class GameMix:
    def __init__(
        self, root: Path, preset: str, source: str, emit: Event, spoken: bool = False
    ) -> None:
        self.root, self.emit = root, emit
        if preset not in ("dpdf", "bandit80", "discord") or source not in ("auto", "zh", "en"):
            raise ValueError("CONFIG")
        self.split = None
        if preset != "discord":
            self.split = Split(StreamingDPDF(root) if preset == "dpdf" else StreamingBandit(root))
        self.segments = Segments(root)
        self.model = Interpreter(root, source, "ko")
        self.model.warmup()
        self.voice = Voice(root) if spoken else None
        self.pool = ThreadPoolExecutor(1)
        self.active: Future | None = None
        # 단일 추론 한 건과 시작 전 대기 두 건을 한 곳에 둔다.
        self.queue = ReceiveQueue[tuple[float, np.ndarray], tuple[str, np.ndarray]](3)
        self.tts = np.empty(0, "f")
        self.queued = False
        self.since = 0.0
        try:
            if self.voice:
                self.pool.submit(self.voice, "확인").result(timeout=8)
        except Exception as exc:  # 모든 OS 합성 오류를 고정 코드로 변환한다.
            self.close()
            raise RuntimeError("VOICE") from exc

    def close(self) -> None:
        self.queue.close()
        self.active = None
        self.tts = np.empty(0, "f")
        if self.voice:
            self.voice.close()
        self.pool.shutdown(wait=False, cancel_futures=True)

    def translate(self, audio: np.ndarray) -> tuple[str, np.ndarray]:
        text = self.model.translate(audio).text
        return text, self.voice(text) if self.voice else np.empty(0, "f")

    @property
    def busy(self) -> bool:
        return bool(self.queue or len(self.tts))

    def poll(self, now: float) -> None:
        if self.active and not self.active.done() and monotonic() - self.since > 5:
            raise RuntimeError("STALLED")
        if self.active and self.active.done() and not len(self.tts) and not self.queued:
            ticket = self.queue.first()
            lag = now - ticket.job[0]
            try:
                text, audio = self.active.result()
                if lag >= 2 or len(audio) > SAMPLE_RATE * 8:
                    raise Skip("LATE")
                self.queue.complete(ticket, (text, audio))
            except Skip as exc:
                self.queue.fail(ticket)
                self.emit(dict(kind="skip", code=str(exc)))
            except Exception as exc:
                raise RuntimeError("VOICE") from exc
            self.active = None
            result = self.queue.pop_ready()
            if result is not None:
                text, self.tts = result
                self.emit(dict(kind="caption", text=text, lag=round(lag * 1000)))
        self._start_next(now)

    def _start_next(self, now: float) -> None:
        while self.active is None and self.queue:
            ticket = self.queue.first()
            end, audio = ticket.job
            if now - end >= 2:
                self.queue.fail(ticket)
                self.emit(dict(kind="skip", code="LATE"))
            else:
                self.since = monotonic()
                self.active = self.pool.submit(self.translate, audio)

    def push(self, data: np.ndarray, now: Callable[[], float]) -> None:
        frames = self.split.push(data) if self.split else [(data, data.mean(axis=1))]
        for original, voice in frames:
            for job in self.segments.push(original, voice):
                # 완료된 발화가 있다면 새 발화를 위해 기존 대기를 버리기 전에 먼저 전달한다.
                self.poll(now())
                try:
                    self.queue.reserve(job)
                except Full:
                    self.queue.drop_oldest_waiting()
                    # 대기열 초과는 이미 출력 중인 합성음과 무관하다.
                    event: dict[str, str | bool] = dict(kind="skip", code="LATE")
                    if len(self.tts) or self.queued:
                        event["keepCaption"] = True
                    self.emit(event)
                    self.queue.reserve(job)
        self.poll(now())
