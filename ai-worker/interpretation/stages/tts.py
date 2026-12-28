"""음성 합성 단계. 실제 오디오 없이 첫 음성 조각까지의 결과만 흉내 낸다."""

import asyncio
from dataclasses import dataclass

from interpretation.stages.translation import TranslationResult

# 합성 서버의 첫 조각은 아주 짧아 바로 재생하면 끊긴다. 24kHz 모노 PCM16 1초가 모이면 시작한다.
PLAYABLE_BYTES = 48_000


@dataclass(frozen=True)
class TtsRequest:
    utterance_id: str
    participant_id: str
    sequence: int
    target_lang: str
    text: str
    is_urgent: bool
    is_cancel: bool
    voice_sample_id: str | None
    default_voice_id: str


@dataclass(frozen=True)
class TtsResult:
    utterance_id: str
    participant_id: str
    target_lang: str
    sample_rate_hz: int | None
    is_urgent: bool
    is_cancel: bool
    duration_ms: int
    error_code: str | None


class SpeechStream:
    """앞부분을 재생하는 동안 뒷부분을 이어 받는 통역음. 읽는 위치는 청자마다 따로 둔다."""

    def __init__(self, pcm: bytes = b"") -> None:
        self.pcm = bytearray(pcm)
        self.ended = False
        # 합성이 도중에 실패했다. 받은 앞부분도 더 재생하지 않는다.
        self.failed = False

    def end(self, *, failed: bool = False) -> None:
        self.ended = True
        self.failed = failed


def lift_limit(limit: asyncio.Timeout, until: float | None = None) -> None:
    """소리가 나가기 시작하면 첫 소리까지의 제한을 푼다. 이미 지났으면 시간 초과로 끝낸다."""
    if limit.expired():
        raise TimeoutError
    limit.reschedule(until)


def build_tts_request(
    translation: TranslationResult,
    *,
    sequence: int,
    voice_sample_id: str | None,
    default_voice_id: str,
) -> TtsRequest | None:
    if translation.error_code is not None or not translation.text.strip():
        return None
    return TtsRequest(
        utterance_id=translation.utterance_id,
        participant_id=translation.participant_id,
        sequence=sequence,
        target_lang=translation.target_lang,
        text=translation.text,
        is_urgent=translation.is_urgent,
        is_cancel=translation.is_cancel,
        voice_sample_id=voice_sample_id,
        default_voice_id=default_voice_id,
    )


def _fake_attempt(voice_id: str, sequence: int) -> tuple[int, bool]:
    """모의 소요 시간(ms)과 첫 조각의 성공 여부를 돌려준다."""
    return 150, bool(voice_id.strip())


async def synthesize(request: TtsRequest, *, timeout_ms: int | None = None) -> TtsResult:
    """순서는 호출자가 정한다. 제한 시간이 주어지면 두 시도가 함께 쓴다."""
    elapsed_ms = 0
    error_code = "TTS_FAILED"
    for voice_id in (request.voice_sample_id, request.default_voice_id):
        if voice_id is None:
            continue
        if timeout_ms is not None and elapsed_ms >= timeout_ms:
            error_code = "TTS_TIMEOUT"
            break
        duration_ms, success = _fake_attempt(voice_id, request.sequence)
        elapsed_ms += duration_ms
        if timeout_ms is not None and elapsed_ms > timeout_ms:
            elapsed_ms = timeout_ms
            error_code = "TTS_TIMEOUT"
            break
        if success:
            error_code = None
            break
    return TtsResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        target_lang=request.target_lang,
        sample_rate_hz=24000 if error_code is None else None,
        is_urgent=request.is_urgent,
        is_cancel=request.is_cancel,
        duration_ms=elapsed_ms,
        error_code=error_code,
    )
