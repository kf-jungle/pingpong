"""브라우저 출력으로 확인할 수 없는 발화를 재생 성공으로 집계하지 않는다."""

from array import array

import pytest

from interpretation.playout import SAMPLE_RATE_HZ
from scripts.check_browser_playback import locate

LEVELS = [0, 0, 7, 1, 6, 4, 1, 0]
SENT = array("h", (level for level in LEVELS for _ in range(SAMPLE_RATE_HZ // 50))).tobytes()


def test_출력_앞뒤_침묵과_문장_시작의_무음을_제외한다() -> None:
    start, score = locate(SENT, [0.0] * 5 + LEVELS + [0.0] * 3)
    assert start == 7
    assert score == pytest.approx(1)


@pytest.mark.parametrize("levels", [[], [0.0] * 10, LEVELS * 2, [v * 0.00001 for v in LEVELS]])
def test_누락_무음_중복_미세한_잡음은_첫_출력을_판정하지_않는다(levels: list[float]) -> None:
    with pytest.raises(ValueError):
        locate(SENT, levels)
