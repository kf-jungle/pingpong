"""음성 인식 단계. 입출력 예시는 `contracts/stages/stt.*.json`에 있다."""

import asyncio
import io
import logging
import time
import wave
from dataclasses import dataclass

import aiohttp

from interpretation import diagnostics
from interpretation.config import SttConfig
from interpretation.stages.glossary import Term

logger = logging.getLogger(__name__)

_FAKE_CONFIG = SttConfig()


@dataclass(frozen=True)
class SttRequest:
    utterance_id: str
    participant_id: str
    speak_lang: str
    is_final: bool
    terms: tuple[Term, ...] = ()


@dataclass(frozen=True)
class Word:
    """시각은 그 발화의 소리가 시작된 때를 0으로 센다."""

    text: str
    start_ms: int
    end_ms: int


@dataclass(frozen=True)
class SttResult:
    utterance_id: str
    participant_id: str
    speak_lang: str
    is_final: bool
    text: str
    words: tuple[Word, ...]
    is_urgent: bool
    is_cancel: bool
    duration_ms: int
    error_code: str | None


_FAKE_WORDS = {
    "ko": (Word("확킬하지", 120, 640), Word("말고", 660, 910), Word("이동하자", 980, 1520)),
    "en": (
        Word("Don't", 100, 320),
        Word("confirm", 340, 700),
        Word("the", 710, 790),
        Word("kill,", 800, 1080),
        Word("let's", 1200, 1400),
        Word("move.", 1420, 1760),
    ),
}


async def transcribe(
    request: SttRequest,
    audio: bytes,
    *,
    config: SttConfig = _FAKE_CONFIG,
    session: aiohttp.ClientSession | None = None,
) -> SttResult:
    """발화 하나를 글로 바꾼다. 실패와 시간 초과는 예외 대신 `error_code`로 알린다.

    `audio`는 16kHz, 모노, 16비트 PCM이다. `config`를 주지 않으면 가짜 응답을 쓴다.
    `session`을 함께 쓰면 발화마다 서버에 새로 연결하지 않는다.
    말소리가 없으면 `text`가 비고 `error_code`는 `None`일 수 있다.
    """
    if config.provider == "fake":
        result = _fake_result(request)
        _log_result(result, config.provider)
        return result

    started = time.perf_counter()
    text, error_code, reason = "", None, None
    try:
        # 연결부터 응답을 다 읽을 때까지를 한 시계로 잰다.
        async with asyncio.timeout(config.timeout_ms / 1000):
            text = await _call_server(request, audio, config, session)
    except TimeoutError:
        error_code = "STT_TIMEOUT"
    except aiohttp.ClientResponseError as error:
        diagnostics.note_error(error, error.status)
        error_code, reason = "STT_FAILED", f"{type(error).__name__}({error.status})"
    except (aiohttp.ClientError, ValueError) as error:
        diagnostics.note_error(error)
        error_code, reason = "STT_FAILED", type(error).__name__
    duration_ms = round((time.perf_counter() - started) * 1000)

    result = SttResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        speak_lang=request.speak_lang,
        is_final=request.is_final,
        text=text,
        words=(),  # 아직 단어별 시각을 요청하지 않는다.
        is_urgent=False,
        is_cancel=False,
        duration_ms=duration_ms,
        error_code=error_code,
    )
    _log_result(result, config.provider, reason)
    return result


def _log_result(result: SttResult, provider: str, reason: str | None = None) -> None:
    """가짜와 실제 결과를 `provider`로 구분한다. 인식한 글과 서버 응답은 남기지 않는다."""
    logger.info(
        "stt utterance_id=%s provider=%s is_final=%s duration_ms=%d error_code=%s reason=%s",
        result.utterance_id,
        provider,
        result.is_final,
        result.duration_ms,
        result.error_code,
        reason,
    )


async def _call_server(
    request: SttRequest, audio: bytes, config: SttConfig, session: aiohttp.ClientSession | None
) -> str:
    """vLLM의 `/v1/audio/transcriptions`를 부른다."""
    if session is None:
        async with aiohttp.ClientSession() as own_session:
            return await _call_server(request, audio, config, own_session)

    form = aiohttp.FormData()
    form.add_field("model", config.model)
    form.add_field("language", request.speak_lang)
    form.add_field("temperature", "0")
    form.add_field("response_format", "json")
    if config.send_terms and (words := _term_words(request)):
        form.add_field("prompt", ", ".join(words))
    form.add_field("file", _to_wav(audio), filename="utterance.wav", content_type="audio/wav")
    url = f"{config.url.rstrip('/')}/audio/transcriptions"
    async with session.post(url, data=form) as response:
        response.raise_for_status()
        body = await response.json()
    text = body.get("text") if isinstance(body, dict) else None
    if not isinstance(text, str):
        raise ValueError("STT 응답에 text가 없습니다.")
    return text.strip()


def _term_words(request: SttRequest) -> list[str]:
    """말하는 언어로 적은 용어만 고른다. 겹치는 말은 한 번만 넣는다."""
    words = (term.word_in(request.speak_lang) for term in request.terms)
    return list(dict.fromkeys(word for word in words if word))


def _to_wav(pcm: bytes) -> bytes:
    """서버가 파일만 받아서 PCM 앞에 WAV 머리말을 붙인다."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(pcm)
    return buffer.getvalue()


def _fake_result(request: SttRequest) -> SttResult:
    """소리와 용어를 쓰지 않고 언어마다 정해 둔 문장을 돌려준다.

    중간 인식에는 앞 두 단어만 준다. 정해 둔 문장이 없는 언어는 실패로 알린다.
    """
    words = _FAKE_WORDS.get(request.speak_lang, ())
    if not request.is_final:
        words = words[:2]
    return SttResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        speak_lang=request.speak_lang,
        is_final=request.is_final,
        text=" ".join(word.text for word in words),
        words=words,
        is_urgent=False,
        is_cancel=False,
        duration_ms=180,
        error_code=None if words else "STT_FAILED",
    )
