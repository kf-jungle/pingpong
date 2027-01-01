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
from scipy.signal import resample_poly

Extract = Callable[[np.ndarray], np.ndarray]
ENCODER = "qwen3-tts-base-1.7b-v1"


def load_encoder(path: Path, engine: str) -> Extract:
    if not path.is_dir():
        raise ValueError("로컬 Base 모델 디렉터리가 필요합니다.")
    config = json.loads((path / "config.json").read_text())
    if config.get("tts_model_type") != "base" or config.get("tts_model_size") != "1b7":
        raise ValueError("Qwen3-TTS 1.7B Base 모델이 필요합니다.")
    if engine == "mlx":
        import mlx.core as mx
        from mlx_audio.tts.utils import load_model

        model = load_model(str(path))
        if model.speaker_encoder is None or model.sample_rate != 24000:
            raise ValueError("Base 모델이 필요합니다.")

        # 등록 전용 프로세스에서는 합성 가중치와 음성 토크나이저가 필요 없다.
        model.talker = None
        model.speech_tokenizer = None
        mx.clear_cache()

        def extract(audio: np.ndarray) -> np.ndarray:
            result = model.extract_speaker_embedding(mx.array(audio))
            return np.asarray(result.astype(mx.float32))

        return extract
    if engine != "torch":
        raise ValueError("지원하지 않는 실행 환경입니다.")
    import torch
    from qwen_tts import Qwen3TTSModel

    torch.set_num_threads(2)
    model = Qwen3TTSModel.from_pretrained(
        str(path), device_map="cpu", dtype=torch.float32, local_files_only=True
    ).model.eval()
    if model.speaker_encoder is None or model.speaker_encoder_sample_rate != 24000:
        raise ValueError("Base 모델이 필요합니다.")

    model.talker = None
    model.speech_tokenizer = None

    @torch.inference_mode()
    def extract_torch(audio: np.ndarray) -> np.ndarray:
        return model.extract_speaker_embedding(audio=audio, sr=24000).float().cpu().numpy()

    return extract_torch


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
        values.size != 2048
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
