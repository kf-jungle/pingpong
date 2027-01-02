"""부모 프로세스와 전용 파이프로만 통신한다. 중간 발화를 EOF에서 완성하지 않는다."""

import json
import sys
from collections import deque
from collections.abc import Callable
from concurrent.futures import Executor, Future, ThreadPoolExecutor
from dataclasses import asdict
from pathlib import Path
from typing import BinaryIO

import numpy as np

from assets import LIVE, verify
from interpret import FRAME, RATE, Interpreter, Skip, detector


def translate(engine: Interpreter, audio: np.ndarray, end: int) -> dict:
    try:
        result = engine.translate(audio)
    except Skip as exc:
        return {"kind": "skip", "code": str(exc)}
    return {"kind": "caption", "end_sample": end, **asdict(result)}


class LiveQueue:
    """추론 한 건과 대기 한 건만 허용한다. 모델 작업에서 출력 파이프에 직접 쓰지 않는다."""

    def __init__(self, engine: Interpreter, send: Callable[[dict], None], pool: Executor) -> None:
        self.engine = engine
        self.send = send
        self.pool = pool
        self.current: Future[dict] | None = None
        self.waiting: tuple[np.ndarray, int] | None = None
        self.end = 0

    def late(self) -> None:
        self.send({"kind": "skip", "code": "LATE"})

    def submit(self, audio: np.ndarray, end: int) -> None:
        if self.current is not None:
            if self.waiting is not None:
                self.late()
            self.waiting = (audio, end)
        else:
            self.end = end
            self.current = self.pool.submit(translate, self.engine, audio, end)

    def advance(self, samples: int) -> bool:
        if self.current is None:
            return True
        if not self.current.done():
            # 소리 입력은 정상이어도 모델이 멈추면 세션 전체를 닫는다.
            return samples - self.end <= 4 * RATE
        result = self.current.result()
        self.current = None
        if samples - self.end >= 2 * RATE:
            self.late()
        else:
            self.send(result)
        if self.waiting is not None:
            audio, end = self.waiting
            self.waiting = None
            if samples - end >= 2 * RATE:
                self.late()
            else:
                self.submit(audio, end)
        return True


def emit(event: dict) -> None:
    print(json.dumps(event, ensure_ascii=True, separators=(",", ":")), flush=True)


def receive(
    root: Path,
    source: str,
    target: str,
    pcm: BinaryIO,
    send: Callable[[dict], None],
    pool: Executor | None = None,
) -> None:
    verify(root, LIVE)
    vad = detector(root)
    engine = Interpreter(root, source, target)
    engine.warmup()
    live = LiveQueue(engine, send, pool) if pool is not None else None
    send({"kind": "ready"})
    samples = 0
    active = False
    # 마찰음이 발성 감지보다 먼저 시작되면 stay/stop의 첫 자음이 사라진다.
    # 최근 384ms만 순환 보관하고, 감지 직전 최대 128ms를 원래 구간에 붙인다.
    history: deque[np.ndarray] = deque(maxlen=12)
    onset = np.empty(0, dtype=np.float32)
    onset_end = 0
    last_end = 0
    while frame := pcm.read(FRAME * 2):
        if len(frame) != FRAME * 2:
            return
        samples += FRAME
        if live and not live.advance(samples):
            send({"kind": "stalled"})
            return
        wave = np.frombuffer(frame, "<i2").astype(np.float32) / 32768
        history.append(wave)
        vad.accept_waveform(wave)
        detected = vad.is_speech_detected()
        if detected and not active:
            onset = np.concatenate(history)
            onset_end = samples
        if active != detected or samples % (FRAME * 8) == 0:
            active = detected
            send({"kind": "progress", "samples": samples, "active": active})
        while not vad.empty():
            segment = vad.front
            audio = np.asarray(segment.samples, dtype=np.float32)
            end = segment.start + len(audio)
            start = max(last_end, segment.start - 4 * FRAME)
            offset = onset_end - len(onset)
            if offset <= start < segment.start <= onset_end:
                audio = np.concatenate([onset[start - offset : segment.start - offset], audio])
            onset = np.empty(0, dtype=np.float32)
            last_end = end
            vad.pop()
            if live:
                live.submit(audio, end)
            else:
                send(translate(engine, audio, end))
            del segment, audio


def main(args: list[str]) -> int:
    try:
        # -u를 쓰면 Windows 파이프에서 프레임 일부만 읽힐 수 있어 표준 입력은 버퍼를 유지한다.
        with ThreadPoolExecutor(max_workers=1) as pool:
            receive(Path(args[0]), args[1], args[2], sys.stdin.buffer, emit, pool)
    except (RuntimeError, ValueError, OSError, IndexError):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
