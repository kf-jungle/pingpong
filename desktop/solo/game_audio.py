"""네이티브 오디오 콜백. 4ms 입출력과 통역용 블록은 독립적으로 진행한다."""

import ctypes as ct
import sys
from pathlib import Path

import numpy as np
import sounddevice as sd

STEP = 480
N = 192
PTR = ct.c_void_p
BLOCK = np.ctypeslib.ndpointer(dtype=np.float32, shape=(N, 2), flags="C_CONTIGUOUS")


class Sound:
    def __init__(self, root: Path, file: bool, volume: float) -> None:
        win = sys.platform == "win32"
        folder = root.parent / "fast"
        if not getattr(sys, "frozen", False) and not (folder / "fast.dll").is_file():
            folder = root.parent / "build" / ("fast-win" if win else "fast-mac")
        self.rn = rn = ct.CDLL(str(folder / ("rnnoise.dll" if win else "librnnoise.dylib")))
        self.lib = lib = ct.CDLL(str(folder / ("fast.dll" if win else "fast.dylib")))
        rn.rnnoise_create.argtypes = [PTR]
        rn.rnnoise_create.restype = PTR
        rn.rnnoise_destroy.argtypes = [PTR]
        rn.rnnoise_destroy.restype = None
        if lib.pp_block_size() != N or rn.rnnoise_get_frame_size() != 480:
            raise ValueError("FRAME")
        lib.pp_create.argtypes = [PTR, PTR, ct.c_int, ct.c_float]
        lib.pp_create.restype = PTR
        lib.pp_destroy.argtypes = [PTR]
        lib.pp_destroy.restype = None
        for fn in (lib.pp_file, lib.pp_voice, lib.pp_read):
            fn.argtypes = [PTR, BLOCK]
        for fn in (lib.pp_failed, lib.pp_gaps, lib.pp_ready, lib.pp_queued, lib.pp_count):
            fn.argtypes = [PTR]
            fn.restype = ct.c_uint
        self.callback = lib.pp_callback
        self.callback.argtypes = [PTR, PTR, ct.c_ulong, PTR, ct.c_ulong, PTR]
        # 첫 호출의 모델 적재 비용을 장치 밖에서 지불하고 상태는 새로 시작한다.
        warm = rn.rnnoise_create(None)
        if not warm:
            raise RuntimeError("MODEL")
        frame = (3000 * np.sin(np.arange(STEP) * 0.1)).astype("f")
        rn.rnnoise_process_frame.argtypes = [PTR, PTR, PTR]
        rn.rnnoise_process_frame.restype = ct.c_float
        rn.rnnoise_process_frame(warm, frame.ctypes.data, frame.ctypes.data)
        rn.rnnoise_destroy(warm)
        self.model = rn.rnnoise_create(None)
        self.ctx = lib.pp_create(self.model, rn.rnnoise_process_frame, file, volume)
        if not self.ctx:
            if self.model:
                rn.rnnoise_destroy(self.model)
            raise RuntimeError("MODEL")

    def direct(self) -> None:
        self.lib.pp_direct.argtypes = [PTR]
        self.lib.pp_direct.restype = None
        self.lib.pp_direct(self.ctx)

    def suppression(self, value: float) -> None:
        self.lib.pp_suppression.argtypes = [PTR, ct.c_float]
        self.lib.pp_suppression.restype = None
        self.lib.pp_suppression(self.ctx, value)

    def stream(self, config: dict) -> sd._StreamBase:
        device = config["output"]["index"]
        live = not config.get("path")
        # sounddevice 0.5.6의 C 콜백 인터페이스다. 출력 중 GIL을 잡지 않는다.
        return sd._StreamBase(
            kind="duplex" if live else "output",
            samplerate=48000,
            blocksize=N,
            channels=2,
            dtype="float32",
            latency="low",
            device=(config["input"]["index"], device) if live else device,
            callback=ct.cast(self.callback, PTR).value,
            userdata=sd._ffi.cast("void *", self.ctx),
        )

    def close(self) -> None:
        if self.ctx:
            self.lib.pp_destroy(self.ctx)
            self.rn.rnnoise_destroy(self.model)
            self.ctx = None

    def read(self, block: np.ndarray) -> bool:
        return bool(self.lib.pp_read(self.ctx, block))

    def feed(self, block: np.ndarray) -> None:
        if not self.lib.pp_file(self.ctx, block):
            raise RuntimeError("STALLED")

    def enqueue(self, block: np.ndarray) -> None:
        if not self.lib.pp_voice(self.ctx, block):
            raise RuntimeError("STALLED")

    @property
    def buffered(self) -> int:
        return self.lib.pp_ready(self.ctx)

    @property
    def queued(self) -> int:
        return self.lib.pp_queued(self.ctx)

    @property
    def count(self) -> int:
        return self.lib.pp_count(self.ctx)

    @property
    def gaps(self) -> int:
        return self.lib.pp_gaps(self.ctx)

    @property
    def failed(self) -> bool:
        return bool(self.lib.pp_failed(self.ctx))
