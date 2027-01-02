"""번역하기 전에 긴급한 말인지, 같은 사람의 앞말을 취소하는지 판별한다.

판별 규칙은 영민이 `feat/PP-43-directive-rules`에서 만든다. 그 브랜치의 같은 파일이 이 파일을
대신하며, 이름과 형식이 같아 워커는 고치지 않아도 된다.
"""

from dataclasses import dataclass, field
from typing import Literal


@dataclass(frozen=True)
class Rules:
    game: str | None
    source_lang: str


@dataclass(frozen=True)
class Turn:
    room_id: str
    worker_epoch: str
    participant_id: str
    speaker_sid: str
    utterance_id: str
    sequence: int
    text: str = field(repr=False)


@dataclass(frozen=True)
class Previous:
    turn: Turn
    pending: bool


@dataclass(frozen=True)
class Directive:
    action: Literal["translate", "cancel_only"] = "translate"
    is_urgent: bool = False
    is_cancel: bool = False
    cancel_target_id: str | None = None


def decide_directive(current: Turn, previous: Previous | None, *, rules: Rules) -> Directive:
    """V03. 규칙이 병합되기 전에는 모든 말을 지금처럼 차례로 통역한다."""
    return Directive()
