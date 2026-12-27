import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, Mock

from interpretation.room_state import RoomState, watch_room_state

GLOSSARY = {"glossary_version": 1, "terms": []}


def room_state(*, voice_clone_on: bool) -> str:
    participant = {
        "participant_id": "p_1",
        "speak_lang": "ko",
        "listen_lang": "ko",
        "interpretation_on": True,
        "voice_clone_on": voice_clone_on,
        "voice_sample_id": "vs_1",
        "default_voice_id": "default_01",
    }
    return json.dumps(
        {
            "room_id": "r_1",
            "version": 1,
            "game": "pubg",
            "glossary_version": 1,
            "participants": [participant],
        }
    )


def test_용어집_응답이_오지_않아도_목소리_복제_끔을_먼저_알린다() -> None:
    glossary_requested_again = asyncio.Event()
    replies = iter([room_state(voice_clone_on=True), json.dumps(GLOSSARY)])

    async def get(key: str) -> str:
        if reply := next(replies, None):
            return reply
        if key.endswith(":state"):
            return room_state(voice_clone_on=False)
        glossary_requested_again.set()
        return await asyncio.Future()  # 끝까지 답하지 않는 용어집 조회

    @asynccontextmanager
    async def pubsub() -> AsyncIterator[AsyncMock]:
        yield AsyncMock()

    async def run() -> list[RoomState | None]:
        changes: list[RoomState | None] = []
        redis = Mock(exists=AsyncMock(return_value=1), get=get, pubsub=pubsub)
        watching = asyncio.create_task(watch_room_state(redis, "r_1", changes.append))
        async with asyncio.timeout(1):
            await glossary_requested_again.wait()
        watching.cancel()
        return changes

    changes = asyncio.run(run())

    assert [state.participants["p_1"].voice_clone_on for state in changes if state] == [True, False]
