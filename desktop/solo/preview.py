"""사용자가 고른 로컬 파일 하나를 메모리에서 처리하고 결과를 패널로 돌려준다."""

import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

from assets import LAB, verify
from interpret import FRAME, RATE
from receiver import receive
from separate import SAMPLE_RATE, separate

MAX_BYTES = 30 * SAMPLE_RATE * 4


def captions(root: Path, speech: np.ndarray, source: str, target: str) -> tuple[list[dict], int]:
    mono = np.clip(resample_poly(speech, 1, 3), -1, 1)
    # 라이브의 EOF는 취소다. 파일 끝에서 마지막 발화가 끝났다는 무음을 명시한다.
    pcm = np.pad(mono, (0, RATE // 2 + FRAME))
    events = []
    receive(root, source, target, io.BytesIO((pcm * 32767).astype("<i2").tobytes()), events.append)
    lines = [
        {
            "end_ms": min(
                round(event["end_sample"] * 1000 / RATE), len(speech) * 1000 // SAMPLE_RATE
            ),
            "text": event["text"],
        }
        for event in events
        if event["kind"] == "caption"
    ]
    return lines, sum(event["kind"] == "skip" for event in events)


def main(args: list[str]) -> None:
    root = Path(args[0])
    verify(root, LAB)
    raw = sys.stdin.buffer.read(MAX_BYTES + 1)
    if not 0 < len(raw) <= MAX_BYTES or len(raw) % 4:
        raise ValueError("SIZE")
    mid = np.frombuffer(raw, dtype="<f4")
    # 짧은 블록은 실제 시간 간격으로 공급한다. 추론 적체와 스케줄링 지연을 함께 잰다.
    speech, report = separate(root, mid, args[1], pace=True)
    lines, skipped = captions(root, speech, args[2], args[3])
    header = json.dumps({**report, "lines": lines, "skipped": skipped}).encode("ascii")
    sys.stdout.buffer.write(struct.pack("<I", len(header)))
    sys.stdout.buffer.write(header)
    sys.stdout.buffer.write(speech.astype("<f4").tobytes())


if __name__ == "__main__":
    main(sys.argv[1:])
