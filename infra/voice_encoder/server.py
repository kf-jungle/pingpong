"""회원 녹음에서 Qwen3-TTS Base 화자 특징만 추출한다. 파일과 요청 본문은 기록하지 않는다."""

import asyncio
import hmac
import io
import json
import os
import wave
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from aiohttp import web
from safetensors import safe_open
from scipy.signal import resample_poly

Extract = Callable[[np.ndarray], np.ndarray]
ENCODER = "qwen3-tts-base-1.7b-v1"
EMBEDDING_DIM = 2048
WEIGHT_DTYPES = {"F32", "BF16", "F16"}


def _speaker_weights(path: Path, framework: str, expected: dict) -> dict:
    # 합성 가중치와 한 파일을 공유해도 화자 인코더에 필요한 텐서만 읽는다.
    prefix = "speaker_encoder."
    with safe_open(path / "model.safetensors", framework=framework, device="cpu") as source:
        keys = {key.removeprefix(prefix) for key in source.offset_keys() if key.startswith(prefix)}
        if keys != expected.keys():
            raise ValueError("화자 인코더 가중치 구성이 일치하지 않습니다.")
        for name, parameter in expected.items():
            tensor = source.get_slice(prefix + name)
            if (
                tuple(tensor.get_shape()) != tuple(parameter.shape)
                or tensor.get_dtype() not in WEIGHT_DTYPES
            ):
                raise ValueError("화자 인코더 가중치 형식이 일치하지 않습니다.")
        return {name: source.get_tensor(prefix + name) for name in expected}


def load_encoder(path: Path, engine: str) -> Extract:
    if not path.is_dir():
        raise ValueError("로컬 Base 모델 디렉터리가 필요합니다.")
    config = json.loads((path / "config.json").read_text())
    speaker = config.get("speaker_encoder_config")
    if (
        config.get("tts_model_type") != "base"
        or config.get("tts_model_size") != "1b7"
        or not isinstance(speaker, dict)
        or speaker.get("enc_dim") != EMBEDDING_DIM
        or speaker.get("sample_rate", 24000) != 24000
        or speaker.get("mel_dim", 128) != 128
        # 합성 모델과 다른 간격으로 특징을 계산해도 텐서 크기 검사는 통과한다.
        or ("enc_dilations" in speaker and speaker["enc_dilations"] != [1, 2, 3, 4, 1])
    ):
        raise ValueError("Qwen3-TTS 1.7B Base 화자 인코더가 필요합니다.")
    if engine == "mlx":
        return load_mlx_encoder(path)
    if engine != "torch":
        raise ValueError("지원하지 않는 실행 환경입니다.")

    import torch
    from qwen_tts.core.models.configuration_qwen3_tts import (
        Qwen3TTSSpeakerEncoderConfig,
    )
    from qwen_tts.core.models.modeling_qwen3_tts import (
        Qwen3TTSSpeakerEncoder,
        mel_spectrogram,
    )

    torch.set_num_threads(1)
    with torch.device("cpu"):
        encoder = Qwen3TTSSpeakerEncoder(
            Qwen3TTSSpeakerEncoderConfig(enc_dim=EMBEDDING_DIM)
        ).float()
    encoder.load_state_dict(_speaker_weights(path, "pt", encoder.state_dict()), strict=True)
    encoder.eval()

    @torch.inference_mode()
    def extract_torch(audio: np.ndarray) -> np.ndarray:
        # qwen-tts 0.1.1의 extract_speaker_embedding과 같은 24 kHz 전처리다.
        mels = mel_spectrogram(
            torch.from_numpy(audio).unsqueeze(0),
            n_fft=1024,
            num_mels=128,
            sampling_rate=24000,
            hop_size=256,
            win_size=1024,
            fmin=0,
            fmax=12000,
        ).transpose(1, 2)
        return encoder(mels)[0].numpy()

    return extract_torch


def load_mlx_encoder(path: Path) -> Extract:
    # safetensors의 MLX 경로가 NumPy를 거쳐 BF16을 읽도록 자료형을 등록한다.
    import ml_dtypes  # noqa: F401
    import mlx.core as mx
    from mlx.utils import tree_flatten
    from mlx_audio.tts.models.qwen3_tts.config import Qwen3TTSSpeakerEncoderConfig
    from mlx_audio.tts.models.qwen3_tts.qwen3_tts import mel_spectrogram
    from mlx_audio.tts.models.qwen3_tts.speaker_encoder import Qwen3TTSSpeakerEncoder

    encoder = Qwen3TTSSpeakerEncoder(Qwen3TTSSpeakerEncoderConfig(enc_dim=EMBEDDING_DIM))
    weights = _speaker_weights(path, "mlx", dict(tree_flatten(encoder.parameters())))
    encoder.load_weights(list(weights.items()), strict=True)
    encoder.eval()
    mx.eval(encoder.parameters())

    def extract_mlx(audio: np.ndarray) -> np.ndarray:
        mels = mel_spectrogram(mx.array(audio), sample_rate=24000)
        return np.asarray(encoder(mels).astype(mx.float32))

    return extract_mlx


def encode(wav: bytes, extract: Extract) -> bytes:
    with wave.open(io.BytesIO(wav), "rb") as source:
        size = source.getnframes()
        if (
            source.getnchannels() != 1
            or source.getsampwidth() != 2
            or source.getframerate() != 16000
            or not 32000 <= size <= 640000
            or len(wav) != 44 + size * 2
        ):
            raise ValueError("녹음 형식 오류")
        samples = np.frombuffer(source.readframes(size), dtype="<i2")
        if samples.size != size:
            raise ValueError("녹음 크기 오류")
    audio = resample_poly(samples.astype(np.float32) / 32768, 3, 2)
    values = np.asarray(extract(audio), dtype="<f4").reshape(-1)
    if (
        values.size != EMBEDDING_DIM
        or not np.isfinite(values).all()
        or not values.any()
        or np.abs(values).max() > 65504
    ):
        raise ValueError("화자 특징 오류")
    return values.tobytes()


def application(token: str, pool: ThreadPoolExecutor, extract: Extract) -> web.Application:
    if not token.isascii() or len(token.strip()) < 32:
        raise ValueError("전용 인증 토큰이 필요합니다.")
    expected = ("Bearer " + token).encode()
    busy = False

    async def handle(request: web.Request) -> web.Response:
        nonlocal busy
        if not hmac.compare_digest(request.headers.get("Authorization", "").encode(), expected):
            raise web.HTTPUnauthorized()
        if request.content_type != "audio/wav" or request.headers.get("Content-Encoding"):
            raise web.HTTPUnsupportedMediaType()
        if busy:
            raise web.HTTPServiceUnavailable()
        busy = True
        try:
            async with asyncio.timeout(3):
                wav = await request.read()
            result = await asyncio.get_running_loop().run_in_executor(pool, encode, wav, extract)
            return web.Response(
                body=result,
                content_type="application/octet-stream",
                headers={"Cache-Control": "no-store", "X-Voice-Encoder": ENCODER},
            )
        except (wave.Error, EOFError, ValueError):
            raise web.HTTPBadRequest() from None
        except TimeoutError:
            raise web.HTTPRequestTimeout() from None
        except web.HTTPException:
            raise
        except Exception:  # noqa: BLE001 - 제삼자 모델의 예외에 포함된 음성 데이터 노출 방지
            # 모델 예외에 입력값이 포함될 수 있어 응답과 로그로 전달하지 않는다.
            raise web.HTTPServiceUnavailable() from None
        finally:
            busy = False

    app = web.Application(client_max_size=1280045, handler_args={"auto_decompress": False})
    app.router.add_post("/v1/embedding", handle)
    return app


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=1) as pool:
        encoder = pool.submit(
            load_encoder,
            Path(os.environ["VOICE_MODEL_DIR"]).resolve(),
            os.environ.get("VOICE_ENGINE", "torch"),
        ).result()
        web.run_app(
            application(os.environ["VOICE_EMBEDDING_TOKEN"], pool, encoder),
            host="127.0.0.1",
            port=int(os.environ.get("VOICE_ENCODER_PORT", "28004")),
            access_log=None,
        )
