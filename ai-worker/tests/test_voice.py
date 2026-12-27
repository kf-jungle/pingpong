import asyncio
import json
from dataclasses import asdict, replace
from pathlib import Path

import pytest

from interpretation.room_snapshot import RoomSnapshot, read_room_snapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import synthesize
from interpretation.stages.voice import (
    DefaultVoiceRegistry,
    build_speaker_tts_request,
    default_voice_id_for_number,
    select_speaker_voices,
)

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"


def load_json(relative_path: str) -> dict:
    return json.loads((CONTRACTS / relative_path).read_text(encoding="utf-8"))


def test_서로_다른_화자_4명에게_구별되는_기본_목소리가_선택된다() -> None:
    voices = [default_voice_id_for_number(n) for n in (1, 2, 3, 4)]

    assert voices == ["default_01", "default_02", "default_03", "default_04"]
    assert len(set(voices)) == 4
    assert default_voice_id_for_number(5) == "default_01"


@pytest.mark.parametrize("number", [0, -2, True, 1.5])
def test_참여자_번호가_양의_정수가_아니면_오류를_낸다(number: int | float) -> None:
    with pytest.raises(ValueError):
        default_voice_id_for_number(number)


def test_같은_참여자가_재접속해도_기본_목소리를_유지하고_방_종료_시_정리한다() -> None:
    registry = DefaultVoiceRegistry()

    first = select_speaker_voices(
        {
            "participant_id": "p_2",
            "number": 2,
            "voice_clone_on": False,
            "voice_sample_id": None,
            "default_voice_id": "default_02",
        },
        room_id="r_7",
        registry=registry,
    )
    reconnected = select_speaker_voices(
        {
            "participant_id": "p_2",
            "number": 4,
            "voice_clone_on": False,
            "voice_sample_id": None,
        },
        room_id="r_7",
        registry=registry,
    )

    assert first.default_voice_id == "default_02"
    assert reconnected.default_voice_id == "default_02"

    registry.clear_room("r_7")
    after_clear = select_speaker_voices(
        {
            "participant_id": "p_2",
            "number": 4,
            "voice_clone_on": False,
            "voice_sample_id": None,
        },
        room_id="r_7",
        registry=registry,
    )
    assert after_clear.default_voice_id == "default_04"


def test_복제_준비_중이거나_꺼져_있으면_기본_목소리로_합성_요청을_만든다() -> None:
    participant = {
        "participant_id": "p_1",
        "number": 1,
        "voice_clone_on": True,
        "voice_sample_id": "vs_123",
        "default_voice_id": "default_01",
    }

    unknown = select_speaker_voices(participant)
    collecting = select_speaker_voices(participant, ready_voice_sample_ids=set())
    ready = select_speaker_voices(participant, ready_voice_sample_ids={"vs_123"})
    clone_off = select_speaker_voices(
        {**participant, "voice_clone_on": False}, ready_voice_sample_ids={"vs_123"}
    )

    assert unknown.voice_sample_id is None
    assert unknown.default_voice_id == "default_01"
    assert collecting.voice_sample_id is None
    assert collecting.default_voice_id == "default_01"
    assert ready.voice_sample_id == "vs_123"
    assert ready.default_voice_id == "default_01"
    assert clone_off.voice_sample_id is None
    assert clone_off.default_voice_id == "default_01"


def test_방_스냅샷과_번역_결과에서_화자별_TTS_요청을_만들어_합성까지_이어진다() -> None:
    redis_data = {
        "room:r_7:state": (CONTRACTS / "redis/state.json").read_text(encoding="utf-8"),
        "room:r_7:glossary:v1": (CONTRACTS / "redis/glossary.json").read_text(encoding="utf-8"),
    }

    async def fake_get(key: str) -> str | None:
        return redis_data.get(key)

    snapshot = asyncio.run(read_room_snapshot("r_7", fake_get))
    translation_p1 = TranslationResult(**load_json("stages/translation.result.json"))
    translation_p2 = replace(translation_p1, utterance_id="u_2", participant_id="p_2")

    req1 = build_speaker_tts_request(translation_p1, snapshot, sequence=1)
    req2 = build_speaker_tts_request(translation_p2, snapshot, sequence=2)

    assert req1 is not None
    assert req2 is not None
    assert asdict(req1) == load_json("stages/tts.request.json")
    assert req1.default_voice_id == "default_01"
    assert req2.default_voice_id == "default_02"
    assert req1.default_voice_id != req2.default_voice_id
    assert asdict(asyncio.run(synthesize(req1))) == load_json("stages/tts.result.json")


def test_방_상태에_없는_화자는_TTS_요청을_거부한다() -> None:
    snapshot = RoomSnapshot(
        room_id="r_7",
        version=1,
        glossary_version=1,
        game="pubg",
        participants={},
        terms=(),
    )
    translation = TranslationResult(**load_json("stages/translation.result.json"))

    with pytest.raises(ValueError, match="화자가 없습니다"):
        build_speaker_tts_request(translation, snapshot, sequence=1)
