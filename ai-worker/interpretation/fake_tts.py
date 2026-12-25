"""가짜 음성 합성. 요청과 결과의 모양은 `docs/api/tts-room-functions.md` 4.1절을 따른다.

PP-10과 PP-19의 `stages/tts.py`가 합쳐지면 이 파일은 지우고 그쪽을 쓴다.
"""

import math
from array import array
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from interpretation.player import Player

SAMPLE_RATE_HZ = 24_000

_FAKE_TONE_HZ = {"ko": 440, "en": 660, "ja": 880, "zh": 1100}
_FAKE_TONE_SECONDS = 0.8


@dataclass(frozen=True)
class TtsRequest:
    """듣는 사람마다가 아니라 필요한 언어마다 하나씩 만든다."""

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


async def synthesize(request: TtsRequest, player: "Player") -> TtsResult:
    """가짜 응답이다. 글을 읽지 않고 언어마다 높이가 다른 신호음을 재생기에 넘긴다."""
    tone_hz = _FAKE_TONE_HZ.get(request.target_lang)
    if tone_hz:
        player.play(request, _tone(tone_hz))
    return TtsResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        target_lang=request.target_lang,
        sample_rate_hz=SAMPLE_RATE_HZ if tone_hz else None,
        is_urgent=request.is_urgent,
        is_cancel=request.is_cancel,
        duration_ms=0,
        error_code=None if tone_hz else "TTS_FAILED",
    )


def _tone(hz: int) -> bytes:
    """24kHz 모노 16비트 PCM."""
    step = 2 * math.pi * hz / SAMPLE_RATE_HZ
    count = int(SAMPLE_RATE_HZ * _FAKE_TONE_SECONDS)
    return array("h", (int(6000 * math.sin(step * i)) for i in range(count))).tobytes()
