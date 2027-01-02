"""기기 한국어 음성을 스피커로 직접 보내지 않고 믹서용 PCM으로 받는다."""

import io
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly


async def windows_voice(text: str) -> tuple[int, np.ndarray]:
    from winrt.windows.media.speechsynthesis import SpeechSynthesizer
    from winrt.windows.storage.streams import DataReader

    with SpeechSynthesizer() as synth:
        synth.voice = next(v for v in synth.all_voices if v.language.lower().startswith("ko-"))
        synth.options.speaking_rate = 1.12
        with await synth.synthesize_text_to_stream_async(text) as stream:
            size = stream.size
            if not 44 < size < 4_000_000:
                raise ValueError("VOICE")
            with DataReader(stream.get_input_stream_at(0)) as reader:
                if await reader.load_async(size) != size:
                    raise ValueError("VOICE")
                data = bytearray(size)
                reader.read_bytes(data)
    rate, samples = wavfile.read(io.BytesIO(data))
    return rate, samples.astype("f")


class Voice:
    def __init__(self, root: Path) -> None:
        self.child = None
        if sys.platform == "darwin":
            folder = root.parent if getattr(sys, "frozen", False) else root.parent / "build"
            self.child = subprocess.Popen(
                [folder / "game-speech"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            )

    def close(self) -> None:
        if self.child:
            self.child.kill()
            self.child.wait()

    def __call__(self, text: str) -> np.ndarray:
        if self.child:
            self.child.stdin.write((" ".join(text.split()) + "\n").encode())
            self.child.stdin.flush()
            stream = self.child.stdout
            rate = int.from_bytes(stream.read(4), "little")
            length = int.from_bytes(stream.read(4), "little")
            if not 0 < length < 9000000:
                raise ValueError("VOICE")
            samples = np.frombuffer(stream.read(length), dtype="<f4")
        elif sys.platform == "win32":
            import asyncio

            from winrt.runtime import ApartmentType, init_apartment, uninit_apartment

            init_apartment(ApartmentType.MULTI_THREADED)
            try:
                rate, samples = asyncio.run(windows_voice(text))
            finally:
                uninit_apartment()
        else:
            raise RuntimeError("VOICE")
        return normalize(rate, samples)


def normalize(rate: int, samples: np.ndarray) -> np.ndarray:
    if samples.ndim == 2:
        samples = samples.mean(axis=1)
    if not 8000 <= rate <= 96000 or not len(samples) or not np.isfinite(samples).all():
        raise ValueError("VOICE")
    peak = float(np.abs(samples).max())
    audible = np.flatnonzero(np.abs(samples) > peak * 0.005)
    if not len(audible):
        raise ValueError("VOICE")
    samples = samples[max(0, audible[0] - rate // 100) : audible[-1] + rate // 20]
    pcm = resample_poly(samples / peak, 48000, rate)
    gain = min(0.55, 0.086 / np.sqrt(np.mean(pcm**2)))
    return (pcm * gain).astype("f")
