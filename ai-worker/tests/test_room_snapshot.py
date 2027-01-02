import asyncio
import json
from unittest.mock import AsyncMock, call

import pytest
from redis.exceptions import ConnectionError, RedisError, TimeoutError

from interpretation.room_snapshot import LastTerms, read_room_snapshot
from interpretation.stages.glossary import Term


@pytest.mark.parametrize(
    "state",
    [None, {"room_id": "r_2", "glossary_version": 1}, {"room_id": "r_1"}],
)
def test_방_상태가_없거나_다른_방이거나_용어집_번호가_없으면_조회하지_않는다(
    state: dict | None,
) -> None:
    get = AsyncMock(return_value=json.dumps(state) if state else None)

    with pytest.raises(ValueError):
        asyncio.run(read_room_snapshot("r_1", get))

    get.assert_awaited_once_with("room:r_1:state")


def test_참여자_ID가_중복되면_화자를_덮어쓰지_않고_거부한다() -> None:
    state = {
        "room_id": "r_1",
        "glossary_version": 1,
        "participants": [
            {"participant_id": "p_1", "default_voice_id": "default_01"},
            {"participant_id": "p_1", "default_voice_id": "default_02"},
        ],
    }
    get = AsyncMock(return_value=json.dumps(state))

    with pytest.raises(ValueError, match="중복"):
        asyncio.run(read_room_snapshot("r_1", get))

    get.assert_awaited_once_with("room:r_1:state")


STATE = {
    "room_id": "r_1",
    "version": 2,
    "game": "pubg",
    "map": "erangel",
    "glossary_version": 3,
    "participants": [{"participant_id": "p_1"}],
}
TERM = {
    "term_id": "t_1",
    "layer": "GAME",
    "source_text": "확킬",
    "source_lang": "ko",
    "translations": {"en": "confirm the kill"},
}
LAST = LastTerms("pubg", "erangel", (Term(**TERM),))


@pytest.mark.parametrize(("last", "expected"), [(None, ()), (LAST, LAST.terms)])
@pytest.mark.parametrize(
    "glossary",
    [
        None,
        "{",
        json.dumps({"glossary_version": 2, "terms": [TERM]}),
        json.dumps({"room_id": "r_2", "glossary_version": 3, "terms": [TERM]}),
        json.dumps({"glossary_version": 3}),
        json.dumps({"glossary_version": 3, "terms": [{"term_id": "t_1"}]}),
    ],
)
def test_용어집만_못_읽으면_다른_버전을_찾지_않고_최신_참여자와_마지막_용어를_쓴다(
    glossary: str | None, last: LastTerms | None, expected: tuple[Term, ...]
) -> None:
    get = AsyncMock(side_effect=[json.dumps(STATE), glossary])

    snapshot = asyncio.run(read_room_snapshot("r_1", get, last))

    assert snapshot.participants.keys() == {"p_1"}
    assert snapshot.terms == expected
    assert snapshot.glossary_error
    assert get.await_args_list == [call("room:r_1:state"), call("room:r_1:glossary:v3")]


@pytest.mark.parametrize("error", [ConnectionError(), TimeoutError()])
def test_용어집_조회_중_연결이_끊기거나_시간이_초과돼도_방금_읽은_설정을_쓴다(
    error: RedisError,
) -> None:
    state = {**STATE, "participants": [{"participant_id": "p_1", "voice_clone_on": False}]}
    get = AsyncMock(side_effect=[json.dumps(state), error])

    snapshot = asyncio.run(read_room_snapshot("r_1", get, LAST))

    assert snapshot.participants["p_1"]["voice_clone_on"] is False
    assert snapshot.terms == LAST.terms
    assert snapshot.glossary_error == type(error).__name__


@pytest.mark.parametrize("glossary", [None, TimeoutError()])
@pytest.mark.parametrize(
    "changed", [{"game": "valorant", "map": None}, {"map": "miramar"}, {"map": None}]
)
def test_게임이나_맵이_바뀐_뒤_용어집을_못_읽으면_앞_게임의_용어를_쓰지_않는다(
    changed: dict[str, str | None], glossary: RedisError | None
) -> None:
    get = AsyncMock(side_effect=[json.dumps({**STATE, **changed}), glossary])

    snapshot = asyncio.run(read_room_snapshot("r_1", get, LAST))

    assert snapshot.terms == ()
    assert snapshot.glossary_error


def test_정상으로_읽은_빈_용어집은_마지막_용어를_대신한다() -> None:
    glossary = {"glossary_version": 3, "terms": []}
    get = AsyncMock(side_effect=[json.dumps(STATE), json.dumps(glossary)])

    snapshot = asyncio.run(read_room_snapshot("r_1", get, LAST))

    assert (snapshot.terms, snapshot.glossary_error) == ((), None)


def test_형식이_틀린_용어만_빼고_늘어난_필드는_무시한다() -> None:
    terms = [
        TERM,
        "용어가 아님",
        {"term_id": "t_2"},
        {**TERM, "term_id": "t_3", "source_text": 5},
        {**TERM, "term_id": "t_4", "translations": {"en": None}},
        {**TERM, "term_id": "t_5", "note": "새 필드"},
    ]
    glossary = {"glossary_version": 3, "terms": terms}
    get = AsyncMock(side_effect=[json.dumps(STATE), json.dumps(glossary)])

    snapshot = asyncio.run(read_room_snapshot("r_1", get))

    assert snapshot.terms == (Term(**TERM), Term(**{**TERM, "term_id": "t_5"}))
    assert snapshot.glossary_error
