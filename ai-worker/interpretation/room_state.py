"""Redis의 방 상태와 용어집을 읽는다. 쓰기는 API 서버만 한다."""

import asyncio
import json
import logging
from collections.abc import Callable
from dataclasses import dataclass, fields, replace
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from interpretation.room_snapshot import LastTerms, read_room_snapshot
from interpretation.stages.glossary import Term

logger = logging.getLogger(__name__)

RETRY_SECONDS = 1


@dataclass(frozen=True)
class Participant:
    participant_id: str
    speak_lang: str
    listen_lang: str
    interpretation_on: bool
    voice_clone_on: bool
    voice_sample_id: str | None
    default_voice_id: str


@dataclass(frozen=True)
class RoomState:
    version: int
    glossary_version: int
    game: str
    map: str | None
    participants: dict[str, Participant]
    terms: tuple[Term, ...]
    glossary_error: str | None


async def read_room_state(
    redis: Redis,
    room_id: str,
    last: LastTerms | None,
    on_settings: Callable[[dict[str, Participant], str, str | None], None],
) -> RoomState | None:
    if not await redis.exists(f"room:{room_id}:state"):
        return None  # 아직 아무도 들어오지 않았거나 끝난 방이다.
    snapshot = await read_room_snapshot(
        room_id,
        redis.get,
        last,
        lambda items, game, game_map: on_settings(_participants(items), game, game_map),
    )
    return RoomState(
        version=snapshot.version,
        glossary_version=snapshot.glossary_version,
        game=snapshot.game,
        map=snapshot.map,
        participants=_participants(snapshot.participants),
        terms=snapshot.terms,
        glossary_error=snapshot.glossary_error,
    )


def _participants(items: dict[str, dict[str, Any]]) -> dict[str, Participant]:
    return {participant_id: _participant(item) for participant_id, item in items.items()}


def _participant(item: dict[str, Any]) -> Participant:
    """워커가 쓰는 필드만 꺼낸다. 명세에 필드가 늘어도 멈추지 않는다."""
    # 문자열 "false"도 참이므로 진짜 `true`일 때만 켠다.
    return Participant(
        **{
            field.name: item[field.name] is True if field.type is bool else item[field.name]
            for field in fields(Participant)
        }
    )


def _read_pending_ended(message: object) -> dict[str, Any] | None:
    """방 상태에 남지 않는 알림은 이것뿐이다. 나머지 알림은 내용을 보지 않고 상태를 다시 읽는다."""
    if not isinstance(message, dict) or message.get("type") != "message":
        return None
    try:
        notice = json.loads(message["data"])
    except ValueError:
        return None
    if not isinstance(notice, dict) or notice.get("type") != "agent.pending_ended":
        return None
    data = notice.get("data")
    return data if isinstance(data, dict) else None


async def watch_room_state(
    redis: Redis,
    room_id: str,
    on_change: Callable[[RoomState | None], None],
    on_pending_ended: Callable[[dict[str, Any]], None] = lambda _: None,
) -> None:
    """방 상태가 바뀔 때마다 알린다. 처음 상태는 `None`으로 본다. 취소할 때까지 끝나지 않는다.

    `on_pending_ended`에는 음성 명령의 질문이 끝났다는 알림의 `data`를 넘긴다.
    """
    state: RoomState | None = None
    last: LastTerms | None = None

    def set_settings(participants: dict[str, Participant], game: str, game_map: str | None) -> None:
        nonlocal state
        if not state:
            return
        latest = replace(state, participants=participants)
        if (game, game_map) != (state.game, state.map):
            latest = replace(latest, game=game, map=game_map, terms=())
        if latest != state:
            state = latest
            on_change(state)

    while True:
        try:
            async with redis.pubsub() as pubsub:
                # 먼저 구독해야 상태를 읽는 사이에 바뀐 설정을 놓치지 않는다.
                await pubsub.subscribe(f"room:{room_id}")
                while True:
                    # 못 읽은 용어집은 나중에 생겨도 알림이 오지 않으므로 알림이 없어도 다시 읽는다.
                    message = await pubsub.get_message(timeout=RETRY_SECONDS)
                    if ended := _read_pending_ended(message):
                        on_pending_ended(ended)
                    # 용어집 응답이 늦어도 복제 끔을 바로 반영하고 앞 게임의 용어를 쓰지 않도록
                    # 참여자와 게임을 먼저 바꾼다.
                    latest = await read_room_state(redis, room_id, last, set_settings)
                    if latest == state:
                        continue
                    state = latest
                    if state:
                        last = LastTerms(state.game, state.map, state.terms)
                        if state.glossary_error:
                            logger.warning("용어집에 문제가 있습니다: %s", state.glossary_error)
                    on_change(state)
        except (RedisError, OSError) as error:
            # 마지막으로 읽은 상태로 통역을 계속하고, 다시 연결되면 새로 읽는다.
            # 오류 문구에는 서버 주소가 들어 있어 종류만 남긴다.
            logger.warning("방 상태를 읽지 못해 다시 연결합니다: %s", type(error).__name__)
        except (KeyError, TypeError, ValueError):
            # 마지막으로 읽은 상태를 쓰면서 다시 읽는다.
            logger.exception("방 상태를 읽을 수 없습니다")
        # 못 읽는 동안 복제 동의가 철회됐을 수 있어 다시 읽을 때까지 기본 음성을 쓴다.
        # `state`를 바꿔 두어야 다시 읽었을 때 달라진 것으로 보고 원래 설정을 알린다.
        if state:
            set_settings(
                {
                    participant_id: replace(participant, voice_clone_on=False)
                    for participant_id, participant in state.participants.items()
                },
                state.game,
                state.map,
            )
        await asyncio.sleep(RETRY_SECONDS)
