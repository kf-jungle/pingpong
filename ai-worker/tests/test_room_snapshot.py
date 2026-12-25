import asyncio
import json
from unittest.mock import AsyncMock, call

import pytest

from interpretation.room_snapshot import read_room_snapshot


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


@pytest.mark.parametrize(
    "glossary",
    [
        None,
        {"glossary_version": 2, "terms": []},
        {"room_id": "r_2", "glossary_version": 3, "terms": []},
        {"glossary_version": 3},
    ],
)
def test_지정한_용어집이_없거나_일치하지_않으면_다른_버전을_대신_쓰지_않는다(
    glossary: dict | None,
) -> None:
    state = {"room_id": "r_1", "version": 2, "glossary_version": 3, "participants": []}
    get = AsyncMock(side_effect=[json.dumps(state), json.dumps(glossary) if glossary else None])

    with pytest.raises(ValueError):
        asyncio.run(read_room_snapshot("r_1", get))

    assert get.await_args_list == [call("room:r_1:state"), call("room:r_1:glossary:v3")]
