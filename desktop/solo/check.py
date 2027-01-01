"""시험 빌드의 엔진과 모델을 계정, 마이크, 녹음 파일 없이 확인한다."""

import io
import json
from pathlib import Path

import numpy as np

from assets import LAB, LIVE, NOTICES, verify
from interpret import RATE
from receiver import receive
from separate import SAMPLE_RATE, separate


def check(root: Path) -> None:
    verify(root, LIVE | LAB | NOTICES)
    for language in ("en", "zh"):
        events = []
        receive(root, language, "ko", io.BytesIO(bytes(RATE * 2)), events.append)
        if (
            not events
            or events[0] != {"kind": "ready"}
            or any(event["kind"] != "progress" or event["active"] for event in events[1:])
        ):
            raise ValueError("UNEXPECTED_OUTPUT")
    t = np.arange(SAMPLE_RATE // 3, dtype="f") / SAMPLE_RATE
    wave = 0.01 * np.sin(2 * np.pi * 310 * t)
    for preset in ("dpdf", "bandit80", "precise"):
        result, _ = separate(root, wave, preset)
        if not np.all(np.isfinite(result)) or result.shape != wave.shape:
            raise ValueError("OUTPUT")
    print(json.dumps({"assets": True, "engines": 2, "separators": 3, "silence": True}))
