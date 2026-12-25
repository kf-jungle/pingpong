"""Redis의 방 상태와 용어집을 읽는다. 쓰기는 API 서버만 한다."""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass, fields
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

from interpretation.room_snapshot import read_room_snapshot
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
    game: str
    participants: dict[str, Participant]
    terms: tuple[Term, ...]


async def read_room_state(redis: Redis, room_id: str) -> RoomState | None:
    if not await redis.exists(f"room:{room_id}:state"):
        return None  # 아직 아무도 들어오지 않았거나 끝난 방이다.
    snapshot = await read_room_snapshot(room_id, redis.get)
    return RoomState(
        game=snapshot.game,
        participants={
            participant_id: _participant(item)
            for participant_id, item in snapshot.participants.items()
        },
        terms=snapshot.terms,
    )


def _participant(item: dict[str, Any]) -> Participant:
    """워커가 쓰는 필드만 꺼낸다. 명세에 필드가 늘어도 멈추지 않는다."""
    return Participant(**{field.name: item[field.name] for field in fields(Participant)})


async def watch_room_state(
    redis: Redis, room_id: str, on_change: Callable[[RoomState | None], None]
) -> None:
    """방 상태를 처음 한 번, 그리고 바뀔 때마다 알린다. 취소할 때까지 끝나지 않는다."""
    while True:
        try:
            async with redis.pubsub() as pubsub:
                # 먼저 구독해야 상태를 읽는 사이에 바뀐 설정을 놓치지 않는다.
                await pubsub.subscribe(f"room:{room_id}")
                async for message in pubsub.listen():
                    if message["type"] in ("subscribe", "message"):
                        on_change(await read_room_state(redis, room_id))
        except (RedisError, OSError) as error:
            # 마지막으로 읽은 상태로 통역을 계속하고, 다시 연결되면 새로 읽는다.
            # 오류 문구에는 서버 주소가 들어 있어 종류만 남긴다.
            logger.warning("방 상태를 읽지 못해 다시 연결합니다: %s", type(error).__name__)
        except (KeyError, TypeError, ValueError):
            # 가리키는 용어집이 없을 때도 여기로 온다. 마지막으로 읽은 상태를 쓰면서 다시 읽는다.
            logger.exception("방 상태나 용어집을 읽을 수 없습니다")
        await asyncio.sleep(RETRY_SECONDS)
