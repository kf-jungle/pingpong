"""한 발화 안에서만 쓰는 운율. 원음과 문장을 분석 결과에 넣지 않는다."""

import math
import re
from dataclasses import dataclass
from threading import Event

import numpy as np

INPUT_HZ = 16_000
OUTPUT_HZ = 24_000
FRAME = INPUT_HZ // 50
MAX_SHIFT = 2.5
# 앞뒤 여유를 두고 첫 골을 찾아야 상한보다 높은 소리를 절반 높이로 잘못 읽지 않는다.
_LAGS = np.arange(1, INPUT_HZ // 65 + 1)
_WIDTH = 2 * FRAME - len(_LAGS)
_UNITS_PER_SECOND = {"ko": 4.5, "en": 4.5, "ja": 6.0, "zh": 4.5}


@dataclass(frozen=True, repr=False)
class Prosody:
    median_hz: float
    speed: float
    gain_db: float
    rms: float | None = None
    syllables_per_second: float | None = None


def fundamentals(windows: np.ndarray) -> np.ndarray:
    """유효한 기본 주파수만 40 ms 구간 순서대로 반환한다."""
    if not len(windows):
        return np.empty(0)
    power = np.cumsum(windows * windows, axis=1)
    # YIN의 고정 길이 비교 구간을 뒤로 밀어도 창의 끝을 넘지 않는 지연만 사용한다.
    # FFT로 여러 창의 상관을 동시에 계산해도 이 범위에서는 순환 겹침이 없다.
    signal = np.fft.rfft(windows)
    reference = np.fft.rfft(windows[:, :_WIDTH], n=2 * FRAME)
    corr = np.fft.irfft(signal * np.conj(reference))[:, 1 : len(_LAGS) + 1]
    diff = np.maximum(
        power[:, _WIDTH - 1, None] + power[:, _WIDTH:] - power[:, : len(_LAGS)] - 2 * corr, 0
    )
    total = np.cumsum(diff, axis=1)
    curve = diff * _LAGS / np.maximum(total, 1e-15)
    valleys = (
        (curve[:, 1:-1] < 0.15)
        & (curve[:, 1:-1] <= curve[:, :-2])
        & (curve[:, 1:-1] < curve[:, 2:])
        & (total[:, 1:-1] > 1e-8)
    )
    rows = np.flatnonzero(valleys.any(axis=1))
    i = valleys[rows].argmax(axis=1) + 1
    left, mid, right = diff[rows, i - 1], diff[rows, i], diff[rows, i + 1]
    curvature = left - 2 * mid + right
    lag = i + 1 + np.clip(0.5 * (left - right) / np.maximum(curvature, 1e-15), -0.5, 0.5)
    hz = INPUT_HZ / lag
    # 640 Hz는 25샘플이다. 정수화·포물선 보간의 경계 오차만 허용한다.
    reliable = (curvature > 0) & (hz >= 74.9) & (hz <= 640.5)
    return np.clip(hz[reliable], 75, 640)


def _units(text: str, language: str) -> int:
    """한글 음절, 한자·가나, 영어 모음 묶음으로 근사한다. 숫자만 있으면 추정하지 않는다."""
    if language not in _UNITS_PER_SECOND:
        return 0
    return len(re.findall(r"[가-힣一-鿿ぁ-んァ-ヶー]|[aeiouy]+", text.lower()))


def analyse(pcm: bytes, text: str, language: str, stop: Event | None = None) -> Prosody | None:
    """16 kHz 모노 PCM16. 무성음·잡음·신뢰도가 낮은 발화는 보정에 쓰지 않는다."""
    if len(pcm) % 2 or len(pcm) < 2 * FRAME * 6 or (stop and stop.is_set()):
        return None
    data = np.frombuffer(pcm, "<i2").astype(np.float64) / 32768
    blocks = data[: len(data) // FRAME * FRAME].reshape(-1, FRAME)
    powers = blocks.var(axis=1)
    active = np.flatnonzero(powers > 0.012**2)
    if len(active) < 6:
        return None
    windows = np.lib.stride_tricks.sliding_window_view(data, 2 * FRAME)[::FRAME]
    indices = active[active > 0] - 1
    pitches: list[float] = []
    # 긴 발화도 중간에 철회할 수 있도록 한 번에 처리하는 구간을 제한한다.
    for offset in range(0, len(indices), 32):
        if stop and stop.is_set():
            return None
        pitches.extend(fundamentals(windows[indices[offset : offset + 32]]).tolist())
    if (stop and stop.is_set()) or len(pitches) < max(5, len(active) * 0.2):
        return None
    duration = float(active[-1] - active[0] + 1) / 50
    count = _units(text, language)
    rate = count / duration if count else None
    # 짧은 감탄사에는 표기와 발음의 차이가 속도에 크게 반영된다.
    speed = 1.0
    if rate and count >= 3 and duration >= 0.4:
        speed = (rate / _UNITS_PER_SECOND[language]) ** 0.32
    rms = math.sqrt(float(powers[active].mean()))
    gain_db = (20 * math.log10(rms) + 18.0) * 0.55
    return Prosody(
        float(np.median(pitches)),
        float(np.clip(speed, 0.9, 1.1)),
        float(np.clip(gain_db, -2.5, 2.5)),
        rms,
        rate,
    )
