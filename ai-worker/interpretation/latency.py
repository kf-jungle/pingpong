"""발화와 목표 언어마다 말이 끝난 뒤 걸린 시간을 로그 한 줄로 남긴다. 단위는 ms다."""

import logging
import time
from dataclasses import dataclass
from typing import Literal

logger = logging.getLogger(__name__)

# interpreted: 통역음, original: 늦게 대신 들려준 원음,
# live: 브라우저가 이미 실시간 원음을 들려준 말,
# skipped: 취소했거나 인식된 글이나 들을 사람이 없어 아무것도 보내지 않은 말
type Outcome = Literal["interpreted", "original", "live", "skipped"]
type Stage = Literal["stt", "translation", "tts"]
type Voice = Literal["clone", "default"]


def ms_since(started: float) -> int:
    return round((time.monotonic() - started) * 1000)


@dataclass
class Latency:
    sequence: int
    utterance_id: str
    source_lang: str
    target_lang: str
    # 말이 실제로 끝난 시각(`time.monotonic()`)
    ended_at: float
    endpoint: int
    # 인식에 보낸 소리 길이. 말 앞뒤의 조용한 구간도 들어 있다.
    audio_ms: int
    # 말끝이 확인된 뒤에 더 기다린 시간. 그 전에 미리 끝냈으면 0이다.
    # 모델이 쓴 시간은 `diagnostics` 기록에 남는다.
    stt: int | None = None
    translate: int | None = None
    # 합성을 맡긴 때부터 재생할 만큼 모일 때까지. 실패했으면 실패할 때까지
    tts: int | None = None
    failed_stage: Stage | None = None
    # 실제로 내보낸 통역음의 목소리
    voice: Voice | None = None

    def log(self, outcome: Outcome, output_at: float | None = None) -> int | None:
        """대화 내용은 남기지 않는다. `output_at`은 송출을 시작한 시각(`time.monotonic()`)이다.

        말끝부터 송출을 시작할 때까지 걸린 시간을 돌려준다. 내보내지 않았으면 `None`이다.
        """
        total = None if output_at is None else round((output_at - self.ended_at) * 1000)
        queue = None
        # 실패한 말은 제한 시간을 기다린 시간이 섞이므로 통역음만 나눈다.
        if outcome == "interpreted":
            stages = (self.endpoint, self.stt, self.translate, self.tts)
            queue = total - sum(stage or 0 for stage in stages)
        logger.info(
            "latency | %4s | %-6s | %8s | %4s | %9s | %5s | %5s | %7s | %-11s |",
            self.sequence,
            f"{self.source_lang}->{self.target_lang}",
            self.endpoint,
            _cell(self.stt),
            _cell(self.translate),
            _cell(self.tts),
            _cell(queue),
            "-" if total is None else f"{total}ms",
            outcome,
        )
        return total


def _cell(value: int | None) -> int | str:
    return "-" if value is None else value
