"""실제 모델로 기본 목소리를 합성하고 음색별 배율을 잰다. 실행 방법은 docs/api/tts-voice.md."""

import argparse
import asyncio
import hashlib
import json
import math
import wave
from collections import defaultdict
from collections.abc import AsyncIterator
from dataclasses import replace
from http.client import HTTPConnection, HTTPException
from pathlib import Path

import aiohttp
import numpy as np

from interpretation.config import SpeechEndpoints
from interpretation.room_snapshot import read_room_snapshot
from interpretation.stages.qwen_speech import QwenSpeech
from interpretation.stages.qwen_voice import SAMPLE_RATE_HZ, SPEAKERS, synthesize_default
from interpretation.stages.translation import TranslationResult
from interpretation.stages.voice import build_speaker_tts_request, default_voice_id_for_number
from scripts.check_playback import read_wav

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
TEXTS = {
    "ko": "우리 같이 이동해요.",
    "en": "Let's move together.",
    "ja": "一緒に移動しましょう。",
    "zh": "我们一起走吧。",
}


def fetch_local(port: int, model: str, timeout: float, text: str, voice: str, lang: str) -> bytes:
    payload = json.dumps(
        {
            "model": model,
            "input": text,
            "voice": voice,
            "lang_code": lang,
            "response_format": "wav",
            "max_tokens": 120,
            "seed": 17,
        }
    )
    # 합성 예문만 로컬로 보내며 리다이렉트와 외부 프록시를 따르지 않는다.
    conn = HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        conn.request("POST", "/v1/audio/speech", payload, {"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise OSError("모델 서버 응답 오류")
        data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise OSError("합성 예문 응답이 너무 큽니다.")
        return data
    except HTTPException as exc:
        raise OSError("모델 응답을 읽지 못했습니다.") from exc
    finally:
        conn.close()


def print_gains(raw: dict[str, bytearray]) -> None:
    """네 언어의 예문을 이어 붙인 원본의 평균 크기로 `qwen_voice.GAINS`에 적을 값을 구한다."""
    for voice, pcm in raw.items():
        samples = np.frombuffer(bytes(pcm), dtype="<i2").astype(float)
        rms = math.sqrt(np.mean(samples**2))
        # 목표는 -20 dBFS, 증폭은 약 12 dB까지다.
        gain = round(min(32768 * 0.1 / rms, 4.0), 2)
        clipped = np.mean(np.abs(samples * gain) > 32768 * 0.95) * 100
        print(f"{voice} {20 * math.log10(rms / 32768):.1f}dBFS gain={gain} clipped={clipped:.3f}%")


async def main() -> None:
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--model", help="로컬 MLX Audio 서버의 모델")
    source.add_argument("--url", help="vLLM-Omni CustomVoice의 /v1/audio/speech 주소")
    parser.add_argument("--port", type=int, default=18717, help="MLX Audio 서버의 포트")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--timeout-ms", type=int, default=60000)
    args = parser.parse_args()
    output = args.output.resolve()
    if output.is_relative_to(CONTRACTS.parent):
        parser.error("저장소 바깥에 출력 폴더를 지정하세요.")
    output.mkdir(parents=True, exist_ok=True)

    raw: defaultdict[str, bytearray] = defaultdict(bytearray)

    async def stream(text: str, voice: str, lang: str) -> AsyncIterator[bytes]:
        if args.model:
            wav = await asyncio.to_thread(
                fetch_local, args.port, args.model, args.timeout_ms / 1000, text, voice, lang
            )
            raw[voice] += (pcm := read_wav(wav))
            yield pcm
            return
        async with aiohttp.ClientSession() as session:
            speech = QwenSpeech(session, SpeechEndpoints("", args.url))
            async for chunk in speech.default_voice(text, voice, lang):
                raw[voice] += chunk
                yield chunk

    async def get(key: str) -> bytes:
        return (
            CONTRACTS / "redis" / ("state.json" if key.endswith(":state") else "glossary.json")
        ).read_bytes()

    snapshot = await read_room_snapshot("r_7", get)
    translation = TranslationResult(
        **json.loads((CONTRACTS / "stages/translation.result.json").read_text())
    )
    for n in (3, 4):
        snapshot.participants[f"p_{n}"] = {
            "participant_id": f"p_{n}",
            "number": n,
            "default_voice_id": default_voice_id_for_number(n),
            "voice_clone_on": False,
        }
    assigned = [item.get("default_voice_id") for item in snapshot.participants.values()]
    if len(assigned) != len(SPEAKERS) or set(assigned) != set(SPEAKERS):
        raise RuntimeError("화자별 기본 목소리가 중복되거나 누락되었습니다.")
    for lang, text in TEXTS.items():
        hashes = set()
        for seq, participant_id in enumerate(snapshot.participants, 1):
            request = build_speaker_tts_request(
                replace(translation, participant_id=participant_id, target_lang=lang, text=text),
                snapshot,
                sequence=seq,
            )
            if request is None:
                raise RuntimeError("합성 요청이 생성되지 않았습니다.")
            chunks: list[bytes] = []
            result = await synthesize_default(
                request,
                chunks.append,
                stream_pcm=stream,
                timeout_ms=args.timeout_ms,
            )
            voice_id = request.default_voice_id
            if result.error_code:
                raise RuntimeError(f"{lang} {voice_id} {result.error_code}")
            pcm = b"".join(chunks)
            # 짧은 고정 예문에서 모델이 문장 뒤에 다른 말을 덧붙인 사례를 확인한다.
            if not 0.4 <= len(pcm) / (2 * SAMPLE_RATE_HZ) <= 4:
                raise RuntimeError(f"{lang} {voice_id} 예문 길이가 비정상입니다.")
            digest = hashlib.sha256(pcm).hexdigest()
            if digest in hashes:
                raise RuntimeError("같은 언어의 두 음색에서 동일한 음성이 나왔습니다.")
            hashes.add(digest)
            with wave.open(str(output / f"{lang}-{voice_id}.wav"), "wb") as wav:
                wav.setparams((1, 2, SAMPLE_RATE_HZ, 0, "NONE", ""))
                wav.writeframes(pcm)
            print(
                lang,
                voice_id,
                SPEAKERS[voice_id],
                result.duration_ms,
                len(pcm),
                digest[:12],
                flush=True,
            )
    print_gains(raw)


if __name__ == "__main__":
    asyncio.run(main())
