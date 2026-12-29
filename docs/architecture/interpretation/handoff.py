"""PingPong 개발 합의용 참조 함수. 앱 코드와 분리되며 외부 서비스를 호출하지 않는다.
Python 3.10+. 문자열 규칙은 계약 테스트용 한국어 예시만 포함한다.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class Turn:
    room_id: str
    worker_epoch: str
    participant_id: str
    speaker_sid: str
    utterance_id: str
    sequence: int
    text: str
    is_final: bool = True
    error_code: str | None = None


@dataclass(frozen=True)
class Previous:
    turn: Turn
    pending: bool
    is_instruction: bool


@dataclass(frozen=True)
class Directive:
    action: Literal["wait", "skip", "translate", "cancel_only"]
    is_urgent: bool = False
    is_cancel: bool = False
    cancel_target_id: str | None = None


def normalized(text: str) -> str:
    value = unicodedata.normalize("NFC", text).casefold().strip()
    return re.sub(r"[\s.,!?…。，！？]+", "", value)


def decide_directive(current: Turn, previous: Previous | None) -> Directive:
    """영민. previous는 지호가 발화 순번 기준으로 건네는 직전 발화 한 건이다."""
    if current.error_code is not None:
        return Directive("skip")
    if not current.is_final:
        return Directive("wait")
    word = normalized(current.text)
    if not word:
        return Directive("skip")
    # 예시 사전은 전체 구문 일치만 허용한다. "마" 하나로 긴급성을 정하지 않는다.
    urgent = word in {"확킬하지마", "수류탄피해", "지금빠져", "아니지금빠져"}
    if previous is None:
        return Directive("translate", urgent)
    p = previous.turn
    valid = (
        previous.pending and previous.is_instruction and p.is_final
        and p.error_code is None and bool(normalized(p.text))
        and p.room_id == current.room_id and p.worker_epoch == current.worker_epoch
        and p.participant_id == current.participant_id and p.speaker_sid == current.speaker_sid
        and p.utterance_id != current.utterance_id and 0 < p.sequence < current.sequence
    )
    retract = word in {"방금지시취소", "방금말취소"}
    replace = (normalized(p.text), word) in {
        ("들어가", "아니들어가지마"), ("들어가", "아니지금빠져"), ("가", "아니가지마")
    }
    if valid and (retract or replace):
        return Directive("cancel_only" if retract else "translate", urgent, True, p.utterance_id)
    return Directive("translate", urgent)


def route_text(turn: Turn, decision: Directive, *, sound_enabled: bool = False) -> str:
    """상철의 의성어 분기 제안. 원음 전달 권한 및 중복 검사는 재생 직전 별도 적용."""
    if decision.action != "translate" or decision.is_urgent or decision.is_cancel:
        return decision.action
    if sound_enabled and normalized(turn.text) in {"탕탕", "빵야빵야"}:
        return "original"
    return "translate"


def group_listeners(speaker_id: str, source_lang: str, people: list[dict]) -> dict[str, list[str]]:
    """지호. 방 스냅샷에서 현재 접속·수신 권한이 있는 사람만 입력으로 받는다."""
    groups: dict[str, list[str]] = {}
    for person in people:
        lang, pid = person["listen_lang"], person["participant_id"]
        if not person["interpretation_on"] or lang == source_lang or pid == speaker_id:
            continue
        group = groups.setdefault(lang, [])
        if pid not in group:
            group.append(pid)
    return groups


@dataclass(frozen=True)
class VoiceState:
    active: bool
    clone_consent: bool
    voice_clone_on: bool
    redis_synced: bool
    voice_sample_id: str | None
    default_voice_id: str
    ready_ids: tuple[str, ...] | None
    access_denied: bool = False


@dataclass(frozen=True)
class VoicePlan:
    mode: Literal["clone", "default", "stop"]
    voice_sample_id: str | None
    default_voice_id: str | None
    allow_default_retry: bool


def decide_voice(state: VoiceState) -> VoicePlan:
    """소희. 운영 코드는 stages/voice.py의 기존 선택 함수를 재사용한다."""
    if not state.active or state.access_denied or not state.default_voice_id.strip():
        return VoicePlan("stop", None, None, False)
    sample = state.voice_sample_id
    if (state.clone_consent and state.voice_clone_on and state.redis_synced
            and sample and sample in (state.ready_ids or ())):
        return VoicePlan("clone", sample, state.default_voice_id, True)
    return VoicePlan("default", None, state.default_voice_id, False)


def decide_fallback(plan: VoicePlan, *, active: bool, access_denied: bool,
                    cancelled: bool, emitted_bytes: int, retries: int,
                    remaining_ms: int, listener_count: int) -> str | None:
    """소희. 실패한 요청에 한해 대체할 ID를 반환한다. 영민이 한 번만 재호출한다."""
    if (plan.mode == "clone" and plan.allow_default_retry and active and not access_denied
            and not cancelled and emitted_bytes == 0 and retries == 0
            and remaining_ms > 0 and listener_count > 0):
        return plan.default_voice_id
    return None


def priority_key(is_urgent: bool, sequence: int, segment_seq: int = 0) -> tuple[int, int, int]:
    """영민. 같은 청자의 재생 가능한 대기 항목에만 적용한다."""
    return (0 if is_urgent else 1, sequence, segment_seq)


def may_play_original(*, allowed: bool, already_heard: bool, expired: bool,
                      cancelled: bool, emitted_bytes: int) -> bool:
    return allowed and not (already_heard or expired or cancelled) and emitted_bytes == 0


def accept_chunk(*, active: bool, cancelled: bool, expected_epoch: str, epoch: str,
                 expected_sid: str, listener_sid: str, next_chunk: int, chunk: int) -> bool:
    """영민. 한 청자와 한 합성 작업으로 범위를 좁힌 뒤 사용한다."""
    return (active and not cancelled and expected_epoch == epoch and expected_sid == listener_sid
            and 0 <= next_chunk == chunk)
