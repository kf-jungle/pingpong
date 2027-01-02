import io
import unittest
import wave
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from aiohttp.test_utils import TestClient, TestServer
from server import ENCODER, application, encode


def wav() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes(b"\x21\x02" * 32000)
    return buf.getvalue()


class EncoderTests(unittest.IsolatedAsyncioTestCase):
    async def test_전용_인증과_고정_응답(self) -> None:
        def extract(audio: np.ndarray) -> np.ndarray:
            self.assertEqual(audio.size, 48000)
            return np.full((1, 2048), 0.25, dtype="float32")

        token = "a" * 32
        headers = {"Content-Type": "audio/wav", "Authorization": "Bearer " + token}
        with ThreadPoolExecutor(max_workers=1) as pool:
            async with TestClient(TestServer(application(token, pool, extract))) as client:
                target = "/v1/embedding"
                self.assertEqual((await client.post(target, data=wav())).status, 401)
                bad = await client.post(target, headers=headers, data=b"bad")
                self.assertEqual(bad.status, 400)
                res = await client.post(target, headers=headers, data=wav())
                self.assertEqual(res.status, 200)
                self.assertEqual(res.headers["Cache-Control"], "no-store")
                self.assertEqual(res.headers["X-Voice-Encoder"], ENCODER)
                self.assertEqual(await res.read(), b"\0\0\x80\x3e" * 2048)

    def test_잘못된_차원과_유효하지_않은_특징을_거절한다(self) -> None:
        for values in [np.ones(1024), np.zeros(2048), np.full(2048, np.nan)]:
            with self.assertRaises(ValueError):
                encode(wav(), lambda audio, result=values: result)
