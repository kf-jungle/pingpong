"""등록 전용 CPU 인코더. 격리된 내부망에서 서버 A만 호출한다."""

import argparse
import asyncio
import io
import wave
from collections.abc import Callable
from pathlib import Path

import numpy as np
import torch
from aiohttp import web
from qwen_tts.core.models.configuration_qwen3_tts import Qwen3TTSConfig
from qwen_tts.core.models.modeling_qwen3_tts import (
    Qwen3TTSSpeakerEncoder,
    mel_spectrogram,
)
from safetensors import safe_open
from scipy.signal import resample_poly


def load_encoder(directory: Path) -> Qwen3TTSSpeakerEncoder:
    # Base 체크포인트에서 인코더만 읽는다. 합성 모델이나 원격 코드는 로드하지 않는다.
    config = Qwen3TTSConfig.from_pretrained(str(directory), local_files_only=True)
    if (
        config.speaker_encoder_config.enc_dim != 2048
        or config.talker_config.hidden_size != 2048
    ):
        raise ValueError("Qwen3-TTS 1.7B Base 체크포인트가 필요합니다.")
    encoder = Qwen3TTSSpeakerEncoder(config.speaker_encoder_config)
    weights = {}
    for shard in sorted(directory.glob("model*.safetensors")):
        with safe_open(str(shard), framework="pt", device="cpu") as model:
            for key in sorted(model.keys()):
                if key.startswith("speaker_encoder."):
                    weights[key.removeprefix("speaker_encoder.")] = model.get_tensor(
                        key
                    )
    encoder.load_state_dict(weights, strict=True)
    return encoder.cpu().eval()


@torch.inference_mode()
def encode(model: Qwen3TTSSpeakerEncoder, data: bytes) -> bytes:
    with wave.open(io.BytesIO(data)) as wav:
        count = wav.getnframes()
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (
            1,
            2,
            16000,
        ):
            raise ValueError
        if not 32000 <= count <= 640000:
            raise ValueError
        audio = np.frombuffer(wav.readframes(count), dtype="<i2")
        if len(audio) != count or not audio.any():
            raise ValueError
    samples = resample_poly(audio.astype(np.float32) / 32768, 3, 2)
    features = mel_spectrogram(
        torch.from_numpy(samples).unsqueeze(0),
        n_fft=1024,
        num_mels=128,
        sampling_rate=24000,
        hop_size=256,
        win_size=1024,
        fmin=0,
        fmax=12000,
    ).transpose(1, 2)
    vector = model(features)[0].float().numpy()
    if vector.shape != (2048,) or not np.isfinite(vector).all() or not vector.any():
        raise ValueError
    return vector.astype("<f4", copy=False).tobytes()


def create_app(extract: Callable[[bytes], bytes]) -> web.Application:
    app = web.Application(client_max_size=1_280_045)
    # 여러 등록이 겹쳐도 CPU에 대기열을 만들거나 WAV를 파일로 보관하지 않는다.
    lock = asyncio.Lock()

    async def embedding(request: web.Request) -> web.Response:
        if request.content_type != "audio/wav" or request.headers.get(
            "Content-Encoding"
        ):
            raise web.HTTPUnsupportedMediaType
        if lock.locked():
            raise web.HTTPServiceUnavailable
        async with lock:
            try:
                async with asyncio.timeout(3):
                    data = await request.read()
                result = await asyncio.to_thread(extract, data)
            except (ValueError, wave.Error, EOFError):
                raise web.HTTPUnprocessableEntity from None
            except TimeoutError:
                raise web.HTTPRequestTimeout from None
            return web.Response(
                body=result,
                content_type="application/octet-stream",
                headers={"Cache-Control": "no-store"},
            )

    app.router.add_post("/embedding", embedding)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("model", type=Path)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    torch.set_num_threads(2)
    encoder = load_encoder(args.model)
    # 첫 사용자 요청이 라이브러리 초기화 시간을 부담하지 않게 한다.
    with io.BytesIO() as buf:
        with wave.open(buf, "wb") as writer:
            writer.setparams((1, 2, 16000, 0, "NONE", ""))
            writer.writeframes(
                (np.sin(np.arange(32000) * 0.1) * 1000).astype("<i2").tobytes()
            )
        encode(encoder, buf.getvalue())
    web.run_app(
        create_app(lambda data: encode(encoder, data)),
        host=args.host,
        port=8092,
        access_log=None,
    )
