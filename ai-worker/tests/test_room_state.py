import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest

from interpretation.room_state import RoomState, watch_room_state

GLOSSARY = {"glossary_version": 1, "terms": []}


def room_state(
    *, voice_clone_on: bool = False, game: str = "pubg", glossary_version: int = 1
) -> str:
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
            "game": game,
            "map": None,
            "glossary_version": glossary_version,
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


@pytest.mark.parametrize("no_reply", [False, True])
def test_게임을_바꾼_뒤_새_용어집이_없거나_응답이_없으면_읽을_때까지_용어_없이_통역한다(
    no_reply: bool,
) -> None:
    def glossary(version: int, word: str) -> str:
        term = {
            "term_id": "t_1",
            "layer": "GAME",
            "source_text": word,
            "source_lang": "ko",
            "translations": {"en": word},
        }
        return json.dumps({"glossary_version": version, "terms": [term]})

    saved = {"room:r_1:state": room_state(), "room:r_1:glossary:v1": glossary(1, "자기장")}

    arrived = asyncio.Event()

    async def get(key: str) -> str | None:
        if no_reply and key.endswith(":v2"):
            await arrived.wait()
        return saved.get(key)

    async def get_message(*, timeout: float) -> None:  # noqa: ASYNC109 - redis-py와 같은 인자
        await asyncio.sleep(0)

    @asynccontextmanager
    async def pubsub() -> AsyncIterator[AsyncMock]:
        yield AsyncMock(get_message=get_message)

    async def run() -> list[RoomState | None]:
        changes: asyncio.Queue[RoomState | None] = asyncio.Queue()
        redis = Mock(exists=AsyncMock(return_value=1), get=get, pubsub=pubsub)
        watching = asyncio.create_task(watch_room_state(redis, "r_1", changes.put_nowait))
        async with asyncio.timeout(1):
            before = await changes.get()
            saved["room:r_1:state"] = room_state(game="valorant", glossary_version=2)
            missing = await changes.get()
            saved["room:r_1:glossary:v2"] = glossary(2, "스파이크")
            arrived.set()
            after = await changes.get()
            while after and not after.terms:
                after = await changes.get()
        watching.cancel()
        return [before, missing, after]

    states = asyncio.run(run())

    assert [
        (state.game, [term.source_text for term in state.terms]) for state in states if state
    ] == [("pubg", ["자기장"]), ("valorant", []), ("valorant", ["스파이크"])]


def test_설정_변경_알림을_받으면_다음_확인을_기다리지_않고_새_설정을_읽는다() -> None:
    contracts = Path(__file__).parents[2] / "contracts/redis"
    state = json.loads((contracts / "state.json").read_text())
    notice = json.loads((contracts / "settings.updated.json").read_text())
    changed = asyncio.Event()

    async def get(key: str) -> str:
        return json.dumps(state) if key.endswith(":state") else json.dumps(GLOSSARY)

    async def get_message(*, timeout: float) -> dict[str, str] | None:  # noqa: ASYNC109 - redis-py와 같은 인자
        await changed.wait()
        changed.clear()
        return {"type": "message", "data": json.dumps(notice)}

    @asynccontextmanager
    async def pubsub() -> AsyncIterator[AsyncMock]:
        yield AsyncMock(get_message=get_message)

    async def run() -> list[RoomState | None]:
        changes: asyncio.Queue[RoomState | None] = asyncio.Queue()
        redis = Mock(exists=AsyncMock(return_value=1), get=get, pubsub=pubsub)
        watching = asyncio.create_task(watch_room_state(redis, "r_7", changes.put_nowait))
        async with asyncio.timeout(1):
            changed.set()  # 처음 상태를 읽게 한다.
            before = await changes.get()
            # API 서버는 상태를 먼저 저장하고 알린다.
            state["version"] = notice["version"]
            settings = dict(notice["data"])
            speaker = settings.pop("participant_id")
            next(p for p in state["participants"] if p["participant_id"] == speaker).update(
                settings
            )
            changed.set()
            after = await changes.get()
            while after and after.participants == before.participants:
                after = await changes.get()
        watching.cancel()
        return [before, after]

    before, after = asyncio.run(run())

    assert before and after
    assert before.participants["p_1"].listen_lang == "ko"
    assert after.participants["p_1"].listen_lang == "ja"
    assert after.participants["p_1"].speak_lang == "ko"
    assert after.participants["p_2"] == before.participants["p_2"]


def test_질문이_끝났다는_알림만_내용을_넘기고_나머지는_상태를_다시_읽는다() -> None:
    contracts = Path(__file__).resolve().parents[2] / "contracts" / "redis"
    notice = (contracts / "room.agent.pending_ended.json").read_text("utf-8")
    received: list[dict] = []
    read_all = asyncio.Event()

    async def run() -> None:
        pubsub = AsyncMock()
        # 구독 확인, 알림 없음, 다른 알림, 읽을 수 없는 알림이 섞여 온다.
        messages = iter(
            [
                {"type": "subscribe", "data": 1},
                None,
                {"type": "message", "data": '{"type": "room.state_changed", "version": 2}'},
                {"type": "message", "data": "not json"},
                {"type": "message", "data": "[]"},
                {"type": "message", "data": '{"type": "agent.pending_ended", "data": null}'},
                {"type": "message", "data": notice.encode()},
            ]
        )

        async def get_message(**_: object) -> dict | None:
            if (message := next(messages, "end")) != "end":
                return message
            read_all.set()
            return await asyncio.Future()

        pubsub.get_message = get_message

        @asynccontextmanager
        async def subscribing() -> AsyncIterator[AsyncMock]:
            yield pubsub

        async def get(key: str) -> str:
            return room_state() if key.endswith(":state") else json.dumps(GLOSSARY)

        redis = Mock(exists=AsyncMock(return_value=1), get=get, pubsub=subscribing)
        watching = asyncio.create_task(
            watch_room_state(redis, "r_1", lambda _: None, received.append)
        )
        async with asyncio.timeout(1):
            await read_all.wait()
        watching.cancel()

    asyncio.run(run())
    assert received == [json.loads(notice)["data"]]
