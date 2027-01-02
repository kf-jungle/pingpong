"""발화 시작 시점에 방 상태와 그 상태가 가리키는 용어집을 함께 읽는다."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from redis.exceptions import RedisError

from interpretation.stages.glossary import Term


@dataclass(frozen=True)
class RoomSnapshot:
    room_id: str
    version: int
    glossary_version: int
    game: str
    participants: dict[str, dict]
    terms: tuple[Term, ...]
    # 용어집을 읽지 못했거나 일부 용어를 뺐으면 그 이유
    glossary_error: str | None = None
    map: str | None = None


@dataclass(frozen=True)
class LastTerms:
    """같은 방에서 마지막으로 쓴 용어와 그때의 게임, 맵."""

    game: str
    map: str | None
    terms: tuple[Term, ...]


async def read_room_snapshot(
    room_id: str,
    get: Callable[[str], Awaitable[str | bytes | None]],
    last: LastTerms | None = None,
    on_settings: Callable[[dict[str, dict], str, str | None], None] | None = None,
) -> RoomSnapshot:
    """방 상태를 읽지 못하면 예외를 내고, 용어집만 읽지 못하면 `last`의 용어를 쓴다.

    그사이 게임이나 맵이 바뀌었으면 앞 게임의 용어로 통역하지 않도록 용어 없이 돌려준다.
    `on_settings`를 넣으면 용어집을 읽기 전에 참여자, 게임, 맵을 먼저 알린다.
    """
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
    # 필수 값이 빠진 상태는 참여자를 알리기 전에 거른다.
    state_version, game, game_map = state["version"], state["game"], state.get("map")
    if on_settings:
        on_settings(participants, game, game_map)

    last_terms = last.terms if last and (last.game, last.map) == (game, game_map) else ()
    try:
        terms, glossary_error = await _read_terms(room_id, version, get)
    except ValueError as error:
        terms, glossary_error = last_terms, str(error)
    except (RedisError, OSError) as error:
        # 오류 문구에는 서버 주소가 들어 있어 종류만 남긴다.
        terms, glossary_error = last_terms, type(error).__name__

    return RoomSnapshot(
        room_id=room_id,
        version=state_version,
        glossary_version=version,
        game=game,
        participants=participants,
        terms=terms,
        glossary_error=glossary_error,
        map=game_map,
    )


async def _read_terms(
    room_id: str, version: int, get: Callable[[str], Awaitable[str | bytes | None]]
) -> tuple[tuple[Term, ...], str | None]:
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

    items = glossary["terms"]
    terms = tuple(term for item in items if (term := _to_term(item)))
    if items and not terms:
        raise ValueError("형식이 맞는 용어가 하나도 없습니다.")
    excluded = len(items) - len(terms)
    return terms, f"형식이 틀린 용어 {excluded}개를 뺐습니다." if excluded else None


def _to_term(item: object) -> Term | None:
    """형식이 틀리면 `None`이다. 명세에 필드가 늘어도 버리지 않도록 쓰는 필드만 꺼낸다."""
    match item:
        case {
            "term_id": str(term_id),
            "layer": str(layer),
            "source_text": str(source_text),
            "source_lang": str(source_lang),
            "translations": dict(translations),
        } if all(isinstance(text, str) for text in translations.values()):
            return Term(term_id, layer, source_text, source_lang, translations)
    return None
