"""발화 시작 시점에 방 상태와 그 상태가 가리키는 용어집을 함께 읽는다."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from interpretation.stages.glossary import Term


@dataclass(frozen=True)
class RoomSnapshot:
    room_id: str
    version: int
    glossary_version: int
    game: str
    participants: dict[str, dict]
    terms: tuple[Term, ...]


async def read_room_snapshot(
    room_id: str, get: Callable[[str], Awaitable[str | bytes | None]]
) -> RoomSnapshot:
    raw_state = await get(f"room:{room_id}:state")
    if raw_state is None:
        raise ValueError("방 상태가 없습니다.")
    state = json.loads(raw_state)
    if not isinstance(state, dict) or state.get("room_id") != room_id:
        raise ValueError("요청한 방의 상태가 아닙니다.")
    version = state.get("glossary_version")
    if type(version) is not int:
        raise ValueError("방 상태의 용어집 번호가 올바르지 않습니다.")

    participants = {}
    for participant in state["participants"]:
        participant_id = participant["participant_id"]
        if participant_id in participants:
            raise ValueError("방 상태에 참여자 ID가 중복되었습니다.")
        participants[participant_id] = participant

    raw_glossary = await get(f"room:{room_id}:glossary:v{version}")
    if raw_glossary is None:
        raise ValueError("지정된 용어집이 없습니다.")
    glossary = json.loads(raw_glossary)
    if (
        not isinstance(glossary, dict)
        or glossary.get("room_id", room_id) != room_id
        or type(glossary.get("glossary_version")) is not int
        or glossary["glossary_version"] != version
        or not isinstance(glossary.get("terms"), list)
    ):
        raise ValueError("방 상태와 일치하는 용어집이 아닙니다.")

    return RoomSnapshot(
        room_id=room_id,
        version=state["version"],
        glossary_version=version,
        game=state["game"],
        participants=participants,
        terms=tuple(Term(**term) for term in glossary["terms"]),
    )
