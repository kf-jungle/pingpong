"""가짜 음성. 결과는 `stages/tts.py`의 모의 합성을 따르고, 소리만 신호음으로 대신한다.

`stages/tts.py`가 음성을 재생기에 직접 넘기면(PP-19) 이 파일은 지운다.
"""

import math
from array import array
from typing import TYPE_CHECKING

from interpretation.stages import tts
from interpretation.stages.tts import TtsRequest, TtsResult

if TYPE_CHECKING:
    from interpretation.player import Player

SAMPLE_RATE_HZ = 24_000

_FAKE_TONE_HZ = {"ko": 440, "en": 660, "ja": 880, "zh": 1100}
_FAKE_TONE_SECONDS = 0.8


async def synthesize(request: TtsRequest, player: "Player") -> TtsResult:
    """글을 읽지 않고 언어마다 높이가 다른 신호음을 재생기에 넘긴다."""
    result = await tts.synthesize(request)
    if result.error_code is None:
        player.play(request, _tone(_FAKE_TONE_HZ[request.target_lang]))
    return result


def _tone(hz: int) -> bytes:
    """24kHz 모노 16비트 PCM."""
    step = 2 * math.pi * hz / SAMPLE_RATE_HZ
    count = int(SAMPLE_RATE_HZ * _FAKE_TONE_SECONDS)
    return array("h", (int(6000 * math.sin(step * i)) for i in range(count))).tobytes()
