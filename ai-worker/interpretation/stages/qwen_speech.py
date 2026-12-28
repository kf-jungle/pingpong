"""워커에서 Qwen Base와 CustomVoice의 사설 주소로 직접 요청한다."""

import struct
from collections.abc import AsyncIterator
from contextlib import aclosing

import aiohttp

from interpretation.config import SpeechEndpoints, speech_endpoints

MAX_PCM = 48000 * 30
FRAME = 960  # 24 kHz 모노 PCM16의 20ms
LANGUAGES = {"ko": "Korean", "en": "English", "ja": "Japanese", "zh": "Chinese"}


def _check(response: aiohttp.ClientResponse, types: set[str], limit: int) -> None:
    if (
        response.status != 200
        or len(response.headers.getall("Content-Type", [])) != 1
        or response.content_type not in types
        or any(v.lower() != "identity" for v in response.headers.getall("Content-Encoding", []))
        or any(v != "24000" for v in response.headers.getall("x-audio-sample-rate", []))
        or any(v != "1" for v in response.headers.getall("x-audio-channels", []))
        or (response.content_length or 0) > limit
    ):
        raise ValueError("음성 합성 응답을 확인할 수 없습니다.")


def _audible(frame: bytes) -> bool:
    return sum(x * x for (x,) in struct.iter_unpack("<h", frame)) >= 413**2 * (FRAME // 2)


class QwenSpeech:
    def __init__(
        self, session: aiohttp.ClientSession, endpoints: SpeechEndpoints | None = None
    ) -> None:
        # A 전용 인증 헤더가 모델 서버로 전파되지 않게 한다.
        if "Authorization" in session.headers:
            raise ValueError("모델 호출에는 공통 인증 헤더가 없는 세션이 필요합니다.")
        self._session = session
        self._urls = endpoints or speech_endpoints()

    async def default_voice(self, text: str, voice: str, language: str) -> AsyncIterator[bytes]:
        """PP-17이 선택한 기본 음색만 보낸다. 제한 시간은 호출자가 정한다."""
        if not self._urls.default or not text.strip() or len(text) > 512:
            raise ValueError("기본음 요청을 확인할 수 없습니다.")
        body = {
            "task_type": "CustomVoice",
            "input": text,
            "voice": voice,
            "language": language.capitalize(),
            "max_new_tokens": 375,
            "response_format": "pcm",
            "stream_format": "audio",
        }
        try:
            async with aclosing(self._stream(self._urls.default, body)) as chunks:
                async for chunk in chunks:
                    yield chunk
        except aiohttp.ClientError as exc:
            raise OSError("기본음 서버 통신 실패") from exc

    async def clone(self, text: str, lang: str, reference: str) -> AsyncIterator[bytes]:
        if not self._urls.clone or lang not in LANGUAGES or not text.strip() or len(text) > 512:
            raise ValueError("복제 요청을 확인할 수 없습니다.")
        body = {
            "task_type": "Base",
            "input": text,
            "language": LANGUAGES[lang],
            # A가 승인한 등록 화자 이름 또는 기존 샘플의 짧은 읽기 주소 중 하나만 전송한다.
            ("voice" if reference.startswith("pp_") else "ref_audio"): reference,
            "x_vector_only_mode": True,
            "max_new_tokens": 375,
            "response_format": "pcm",
            "stream_format": "audio",
        }
        async with aclosing(self._stream(self._urls.clone, body)) as chunks:
            async for chunk in chunks:
                yield chunk

    async def _stream(self, url: str, body: dict[str, str | int | bool]) -> AsyncIterator[bytes]:
        """앞 무음을 줄인 24 kHz 모노 PCM16을 만들어지는 대로 넘긴다."""
        async with self._session.post(
            url,
            json=body,
            headers={"Accept-Encoding": "identity"},
            allow_redirects=False,
            auto_decompress=False,
        ) as response:
            _check(response, {"audio/pcm", "application/octet-stream"}, MAX_PCM)
            if response.content_length is not None and response.content_length % 2:
                raise ValueError("잘린 PCM입니다.")
            pending = bytearray()
            total = 0
            started = False
            # 앞 무음 중 마지막 100ms는 남긴다. 네트워크 경계가 샘플 중간일 수 있다.
            lead = bytearray()
            previous_sound = False
            async for chunk in response.content.iter_chunked(8192):
                total += len(chunk)
                if total > MAX_PCM:
                    raise ValueError("합성음 크기 초과")
                pending.extend(chunk)
                while not started and len(pending) >= FRAME:
                    frame = pending[:FRAME]
                    del pending[:FRAME]
                    if not lead and frame.startswith(b"RIFF") and frame[8:12] == b"WAVE":
                        raise ValueError("PCM 형식 오류")
                    lead.extend(frame)
                    del lead[: -7 * FRAME]
                    sound = _audible(frame)
                    started = previous_sound and sound
                    previous_sound = sound
                    if started:
                        pending[:0] = lead
                if started and len(pending) >= 2 * FRAME:
                    end = len(pending) - len(pending) % 2
                    yield bytes(pending[:end])
                    del pending[:end]
            if not started or len(pending) % 2:
                raise ValueError("무음 또는 잘린 PCM입니다.")
            if pending:
                yield bytes(pending)
