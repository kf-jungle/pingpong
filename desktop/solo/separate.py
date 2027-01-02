"""게임 수신과 로컬 파일 실험용. 스테레오 중앙 성분에서 대사를 추정한다."""

import os
from collections.abc import Iterator
from pathlib import Path
from time import perf_counter, sleep

# 시험 스크립트에서 직접 가져오는 경우에도 런타임 초기화 전에 적용한다.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"

import numpy as np
import onnxruntime as ort
import sherpa_onnx as sherpa
from scipy.fft import irfft, rfft
from scipy.signal import windows

ort.disable_telemetry_events()

SAMPLE_RATE = 48000
FFT = 2048
HOP = 512
WINDOW = windows.hann(FFT, sym=False).astype("f")
SCALE = np.float32(np.linalg.norm(WINDOW))


def combine(mid: np.ndarray, long: np.ndarray, short: np.ndarray) -> np.ndarray:
    """두 시간 범위 중 짧은 쪽에서 추가로 검출한 대사만 배경에서 감쇠한다."""
    hop = 480
    window = windows.hann(2 * hop, sym=False).astype("f") ** 0.5

    def spectrum(x: np.ndarray) -> np.ndarray:
        padded = np.pad(x, (hop, hop + (-len(x)) % hop))
        frames = np.lib.stride_tricks.sliding_window_view(padded, len(window))[::hop]
        return rfft(frames * window)

    residual = spectrum(mid - long)
    alternate = np.abs(spectrum(mid - short))
    # 짧은 창에서 대사 진폭이 배경의 두 배 이상이면 더 작은 배경 진폭을 쓴다.
    # 그렇지 않으면 긴 창 결과에 가깝게 보간한다. 배경을 증폭하지 않는다.
    confidence = np.minimum(1, (np.abs(spectrum(short)) / (2 * alternate + 1e-8)) ** 2)
    gain = np.minimum(1, alternate / (np.abs(residual) + 1e-8))
    frames = irfft(residual * (1 - confidence * (1 - gain))) * window
    background = (frames[:-1, hop:] + frames[1:, :hop]).ravel()
    return mid - background[: len(mid)]


class Bandit:
    def __init__(self, root: Path, block: int = 0) -> None:
        config = ort.SessionOptions()
        config.intra_op_num_threads = 2
        config.add_session_config_entry("session.intra_op.allow_spinning", "0")
        config.add_free_dimension_override_by_name("chunks", 1)
        if block:
            config.add_free_dimension_override_by_name("frames", 1 + (block + HOP - 1) // HOP)
        self.model = ort.InferenceSession(
            str(root / "bandit_v2_speech.onnx"), config, providers=["CPUExecutionProvider"]
        )

    def estimate(self, mid: np.ndarray) -> np.ndarray:
        # 512의 배수가 아닌 마지막 구간도 창 합성 가중치가 작아지지 않게 한다.
        extra = (-len(mid)) % HOP
        extended = np.pad(mid, (0, extra), mode="reflect")
        padded = np.pad(extended, FFT // 2, mode="reflect")
        frames = np.lib.stride_tricks.sliding_window_view(padded, FFT)[::HOP]
        z = rfft(frames * WINDOW) / SCALE
        features = np.stack([z.real, z.imag], axis=-1)[None]
        prediction = self.model.run(["speech"], {"spec": features})[0][0]
        spectrum = (prediction[..., 0] + 1j * prediction[..., 1]).T
        result = np.zeros_like(padded)
        weight = np.zeros_like(padded)
        for i, frame in enumerate(irfft(spectrum * SCALE)):
            part = slice(i * HOP, i * HOP + FFT)
            result[part] += frame * WINDOW
            weight[part] += WINDOW**2
        valid = slice(FFT // 2, FFT // 2 + len(mid))
        return result[valid] / weight[valid]

    def offline(self, mid: np.ndarray, *, short: bool = False) -> np.ndarray:
        # 긴 파일의 메모리는 제한하고 인접한 구간의 추정치를 교차 합성한다.
        size, fade = (SAMPLE_RATE, SAMPLE_RATE // 10) if short else (512 * HOP, 32 * HOP)
        ramp = np.linspace(0, 1, fade, dtype="f")
        out = np.zeros_like(mid)
        for start in range(0, len(mid), size - fade):
            end = min(start + size, len(mid))
            segment = mid[start:end]
            if short and len(segment) < size:
                segment = np.pad(segment, (0, size - len(segment)), mode="reflect")
            speech = self.estimate(segment)[: end - start]
            if start:
                speech[:fade] *= ramp
            if end < len(mid):
                speech[-fade:] *= 1 - ramp
            out[start:end] += speech
            if end == len(mid):
                break
        return out


class StreamingBandit:
    def __init__(self, root: Path, ms: int = 80) -> None:
        self.size = ms * SAMPLE_RATE // 1000
        self.tail = 0
        self.bandit = Bandit(root, self.size)
        self.bandit.estimate(np.zeros(self.size, dtype="f"))

    def process(self, block: np.ndarray) -> np.ndarray:
        return self.bandit.estimate(block)


class StreamingDPDF:
    # 이 버전의 48 kHz HR 모델에서 측정한 파형 지연 4프레임과 최초 적재 1프레임.
    size = 480
    tail = 5

    def __init__(self, root: Path) -> None:
        cfg = sherpa.OnlineSpeechDenoiserConfig()
        cfg.model.dpdfnet.model = str(root / "dpdfnet2_48khz_hr.onnx")
        self.model = sherpa.OnlineSpeechDenoiser(cfg)
        if self.model.frame_shift_in_samples != self.size or self.model.sample_rate != SAMPLE_RATE:
            raise ValueError("FRAME")
        self.index = 0

    def process(self, block: np.ndarray) -> np.ndarray | None:
        output = self.model(block, SAMPLE_RATE).samples
        self.index += 1
        if self.index <= self.tail:
            return None
        return np.array(output, dtype="f")


def blocks(mid: np.ndarray, size: int, tail: int) -> Iterator[np.ndarray]:
    padding = (-len(mid)) % size + tail * size
    yield from np.pad(mid, (0, padding)).reshape(-1, size)


def simulate(
    mid: np.ndarray, model: StreamingDPDF | StreamingBandit, *, pace: bool = False
) -> tuple[np.ndarray, np.ndarray]:
    """첫 입력 표본부터 출력 준비까지 계산한다. 파일 고속 처리 시에는 밀린 시간만 누적한다."""
    times = []
    outputs = []
    start = perf_counter()
    completed = 0.0
    period = model.size / SAMPLE_RATE
    for index, block in enumerate(blocks(mid, model.size, model.tail)):
        due = (index + 1) * period
        if pace:
            sleep(max(0, start + due - perf_counter()))
        before = perf_counter()
        speech = model.process(block)
        after = perf_counter()
        completed = after - start if pace else max(due, completed) + after - before
        if speech is None:
            continue
        if len(speech) != model.size:
            raise ValueError("ALIGNMENT")
        times.append(1000 * (completed - len(outputs) * period))
        outputs.append(speech)
    return np.concatenate(outputs)[: len(mid)], np.array(times)


def separate(
    root: Path, mid: np.ndarray, preset: str, *, pace: bool = False
) -> tuple[np.ndarray, dict]:
    if not len(mid) or mid.ndim != 1 or not np.isfinite(mid).all():
        raise ValueError("INPUT")
    if preset in ("bandit", "precise"):
        bandit = Bandit(root)
        speech = bandit.offline(mid)
        if preset == "precise":
            speech = combine(mid, speech, bandit.offline(mid, short=True))
        report = {}
    else:
        if preset in ("bandit80", "bandit40"):
            model = StreamingBandit(root, 40 if preset == "bandit40" else 80)
        elif preset == "dpdf":
            model = StreamingDPDF(root)
        else:
            raise ValueError("PRESET")
        speech, latency = simulate(mid, model, pace=pace)
        p50, p95 = np.percentile(latency, [50, 95], method="higher")
        report = {
            "p50_ms": round(float(p50)),
            "p95_ms": round(float(p95)),
            "max_ms": round(float(latency.max())),
            "blocks": latency.size,
        }
    if speech.shape != mid.shape or not np.isfinite(speech).all():
        raise ValueError("OUTPUT")
    return speech, report
