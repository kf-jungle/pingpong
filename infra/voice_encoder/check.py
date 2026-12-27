"""실제 CPU 인코더를 합성 신호로 검사한다. 모델 경로만 인자로 전달한다."""

import asyncio
import io
import sys
import wave
from pathlib import Path

import numpy as np
import torch
from aiohttp.test_utils import TestClient, TestServer
from server import create_app, encode, load_encoder


async def check(directory: Path) -> None:
    torch.set_num_threads(2)
    encoder = load_encoder(directory)
    async with TestClient(
        TestServer(create_app(lambda data: encode(encoder, data)))
    ) as client:
        headers = {"Content-Type": "audio/wav"}
        invalid = await client.post("/embedding", data=b"bad", headers=headers)
        assert invalid.status == 422
        results = []
        for freq in (180, 180, 310):
            signal = np.sin(np.arange(48000) * 2 * np.pi * freq / 16000) * 12000
            buf = io.BytesIO()
            with wave.open(buf, "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes(signal.astype("<i2").tobytes())
            response = await client.post(
                "/embedding", data=buf.getvalue(), headers=headers
            )
            assert (
                response.status == 200
                and response.headers["Cache-Control"] == "no-store"
            )
            vector = np.frombuffer(await response.read(), dtype="<f4")
            assert vector.shape == (2048,) and np.isfinite(vector).all()
            results.append(vector)
        assert np.allclose(results[0], results[1]) and not np.allclose(
            results[0], results[2]
        )
        print(
            "CPU 인코더 통과 (2048차원, 동일 입력 재현 및 다른 입력 구별, 손상 파일 거부)"
        )


if __name__ == "__main__":
    asyncio.run(check(Path(sys.argv[1])))
