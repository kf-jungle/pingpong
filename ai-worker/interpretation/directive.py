"""확정 발화와 동일 화자의 직전 후보 하나만 보는 A1 판별기."""

import re
from dataclasses import dataclass, field
from typing import Literal

from interpretation.directive_rules import Urgency as Urgency
from interpretation.directive_rules import classify_urgency as classify_urgency
from interpretation.directive_rules import normalize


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


def _valid(turn: Turn) -> bool:
    return (
        isinstance(turn, Turn)
        and type(turn.sequence) is int
        and turn.sequence > 0
        and all(
            isinstance(value, str) and bool(value.strip())
            for value in (
                turn.room_id,
                turn.worker_epoch,
                turn.participant_id,
                turn.speaker_sid,
                turn.utterance_id,
                turn.text,
            )
        )
    )


def _eligible(current: Turn, previous: Previous | None) -> bool:
    if not isinstance(previous, Previous) or previous.pending is not True:
        return False
    turn = previous.turn
    return (
        _valid(turn)
        and current.room_id == turn.room_id
        and current.worker_epoch == turn.worker_epoch
        and current.participant_id == turn.participant_id
        and current.speaker_sid == turn.speaker_sid
        and current.utterance_id != turn.utterance_id
        and current.sequence > turn.sequence
    )


# 반대 지시도 정정 표지가 있어야 한다. 표적이나 조건이 붙어 단정할 수 없으면 유지한다.
_KO_OPPOSITES = {
    "들어가": "들어가지마",
    "진입해": "진입하지마",
    "쏴": "쏘지마",
    "밀어": "밀지마",
    "빠져": "빠지지마",
    "멈춰": "멈추지마",
    "엎드려": "엎드리지마",
    "도망가": "도망가지마",
    "피해": "피하지마",
}
_EN_OPPOSITES = {
    word: "don't " + word
    for word in ("go in", "push", "shoot", "fall back", "get back", "stop", "duck", "run")
}


def _command(text: str, lang: str) -> str:
    # 취소 표지 경계를 확인한 뒤에만 지시 안의 문장부호를 말의 휴지로 본다.
    value = re.sub(r"[ !.,]+", " ", normalize(text)).strip()
    if lang == "ko":
        value = value.replace(" ", "")
        value = re.sub(r"^(?:지금|당장|빨리|바로|뒤로|어서){1,4}", "", value)
        return value.removesuffix("요").removesuffix("라")
    value = value.removeprefix("please ").removesuffix(" right now").removesuffix(" now")
    return re.sub(r"^(?:do not |dont )", "don't ", value)


def _cancel(current: Turn, previous: Previous | None, lang: str) -> tuple[bool, str | None]:
    text = normalize(current.text)
    if "?" in text:
        return False, None
    text = text.rstrip("!.,")
    if lang == "ko":
        text = re.sub(r"[ !.,]+", "", text)
        explicit = re.match(r"^(?:(?:방금지시)?취소(?:해요?|요)?)+", text)
        corrective = re.match(r"^(?:아니야?|정정)+", text)
        opposites = _KO_OPPOSITES
    else:
        cancel = r"(?:cancel(?: that| my last order)?|scratch that)\b"
        explicit = re.match(rf"^{cancel}(?:[ !.,]+{cancel})*", text)
        # "No push"는 금지, "No, push"는 직전 금지의 정정일 수 있다.
        corrective = re.match(r"^(?:no(?: *[.!,]+ *no)*(?= *[.!,])|correction\b)", text)
        opposites = _EN_OPPOSITES
    marker = explicit or corrective
    if not marker:
        return False, None
    suffix = text[marker.end() :].strip()
    rest = suffix.strip(" !.,")
    only = explicit is not None and not rest
    if previous is None or not _eligible(current, previous):
        return only, None
    before = _command(previous.turn.text, lang)
    after = _command(rest, lang)
    commands = opposites.keys() | set(opposites.values())
    if before not in commands:
        return only, None
    # "Cancel push"는 push 자체의 철회이고 "Cancel, push"는 새 지시다.
    if lang == "en" and explicit and suffix and suffix[0] not in "!.,":
        if before == after:
            return True, previous.turn.utterance_id
        return False, None
    if (
        only
        or (explicit and after in commands)
        or (corrective and (opposites.get(before) == after or opposites.get(after) == before))
    ):
        return only, previous.turn.utterance_id
    return False, None


def decide_directive(current: Turn, previous: Previous | None, *, rules: Rules) -> Directive:
    """V03. 판정이 불확실하면 현재 발화를 번역하고 이전 지시는 건드리지 않는다."""
    if not _valid(current) or not isinstance(rules, Rules) or rules.source_lang not in ("ko", "en"):
        return Directive()
    urgency = classify_urgency(current.text, game=rules.game, source_lang=rules.source_lang)
    only, target = _cancel(current, previous, rules.source_lang)
    return Directive(
        action="cancel_only" if only else "translate",
        is_urgent=urgency.is_urgent,
        is_cancel=target is not None,
        cancel_target_id=target,
    )
