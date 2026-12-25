import asyncio
import json
from dataclasses import asdict, replace
from pathlib import Path
from unittest.mock import call, patch

from interpretation.room_snapshot import read_room_snapshot
from interpretation.stages.glossary import Term
from interpretation.stages.stt import SttRequest, transcribe
from interpretation.stages.translation import TranslationRequest, TranslationResult, translate
from interpretation.stages.tts import TtsRequest, build_tts_request, synthesize

CONTRACTS = Path(__file__).parents[2] / "contracts" / "stages"


def load(name: str) -> dict:
    return json.loads((CONTRACTS / f"{name}.json").read_text(encoding="utf-8"))


def to_json(value: object) -> dict:
    return json.loads(json.dumps(asdict(value)))


def stt_request() -> SttRequest:
    data = load("stt.request")
    return SttRequest(**{**data, "terms": tuple(Term(**term) for term in data["terms"])})


def translation_request() -> TranslationRequest:
    data = load("translation.request")
    return TranslationRequest(**{**data, "terms": tuple(Term(**term) for term in data["terms"])})


def test_최종_인식_결과가_예시와_같다() -> None:
    assert to_json(asyncio.run(transcribe(stt_request(), b""))) == load("stt.result")


def test_중간_인식_결과가_예시와_같다() -> None:
    request = replace(stt_request(), is_final=False)

    assert to_json(asyncio.run(transcribe(request, b""))) == load("stt.partial")


def test_번역_결과가_예시와_같다() -> None:
    assert to_json(asyncio.run(translate(translation_request()))) == load("translation.result")


def test_최종_인식부터_번역을_거쳐_기본_음성_합성_요청까지_한_발화가_이어진다() -> None:
    redis = CONTRACTS.parent / "redis"
    values = {
        "room:r_7:state": (redis / "state.json").read_bytes(),
        "room:r_7:glossary:v1": (redis / "glossary.json").read_bytes(),
    }

    async def get(key: str) -> bytes:
        return values[key]

    joined = json.loads((CONTRACTS.parent / "room.entry.response.json").read_bytes())
    snapshot = asyncio.run(read_room_snapshot(joined["room_id"], get))
    speaker = snapshot.participants[joined["participant_id"]]
    listener = snapshot.participants["p_2"]
    start = replace(
        stt_request(),
        participant_id=speaker["participant_id"],
        speak_lang=speaker["speak_lang"],
        terms=snapshot.terms,
    )
    assert to_json(start) == load("stt.request")
    stt = asyncio.run(transcribe(start, b""))
    assert stt.is_final and stt.error_code is None

    request = TranslationRequest(
        game=snapshot.game,
        target_lang=listener["listen_lang"],
        utterance_id=stt.utterance_id,
        participant_id=stt.participant_id,
        source_lang=stt.speak_lang,
        text=stt.text,
        is_urgent=stt.is_urgent,
        is_cancel=stt.is_cancel,
        terms=start.terms,
    )
    assert to_json(request) == load("translation.request")

    result = asyncio.run(translate(request))
    assert result.error_code is None
    tts = build_tts_request(
        result,
        sequence=1,
        voice_sample_id=speaker["voice_sample_id"] if speaker["voice_clone_on"] else None,
        default_voice_id=speaker["default_voice_id"],
    )
    assert tts is not None
    assert to_json(tts) == load("tts.request")
    assert to_json(asyncio.run(synthesize(tts))) == load("tts.result")


def test_번역이_실패하거나_공백이면_합성_요청을_만들지_않는다() -> None:
    result = TranslationResult(**load("translation.result"))
    for invalid in (replace(result, text="  "), replace(result, error_code="TRANSLATION_FAILED")):
        assert (
            build_tts_request(
                invalid,
                sequence=1,
                voice_sample_id=None,
                default_voice_id=load("tts.request")["default_voice_id"],
            )
            is None
        )


def test_복제_요청과_합성_결과에_긴급과_취소를_그대로_옮긴다() -> None:
    translation = replace(
        TranslationResult(**load("translation.result")), is_urgent=True, is_cancel=True
    )
    clone = load("tts.clone.request")
    request = build_tts_request(
        translation,
        sequence=7,
        voice_sample_id=clone["voice_sample_id"],
        default_voice_id=clone["default_voice_id"],
    )

    assert request is not None
    assert to_json(request) == {**clone, "sequence": 7, "is_urgent": True, "is_cancel": True}
    result = asyncio.run(synthesize(request))
    assert (result.is_urgent, result.is_cancel) == (True, True)


def test_복제_음성으로_성공하면_기본_음성은_쓰지_않는다() -> None:
    request = TtsRequest(**load("tts.clone.request"))
    with patch("interpretation.stages.tts._fake_attempt", return_value=(150, True)) as attempt:
        result = asyncio.run(synthesize(request))

    attempt.assert_called_once_with(request.voice_sample_id, request.sequence)
    assert to_json(result) == load("tts.result")


def test_복제_실패_후_기본_음성으로_한_번만_재시도한다() -> None:
    request = replace(TtsRequest(**load("tts.clone.request")), sequence=7)
    with patch(
        "interpretation.stages.tts._fake_attempt", side_effect=[(50, False), (100, False)]
    ) as attempt:
        result = asyncio.run(synthesize(request, timeout_ms=1000))

    assert attempt.call_args_list == [
        call(request.voice_sample_id, 7),
        call(request.default_voice_id, 7),
    ]
    assert to_json(result) == load("tts.failed")


def test_기본_음성으로_복구해도_복제_시도_시간을_포함한다() -> None:
    request = TtsRequest(**load("tts.clone.request"))
    with patch("interpretation.stages.tts._fake_attempt", side_effect=[(50, False), (100, True)]):
        result = asyncio.run(synthesize(request, timeout_ms=1000))

    assert to_json(result) == load("tts.result")


def test_복제와_기본_음성은_제한_시간을_공유한다() -> None:
    request = TtsRequest(**load("tts.clone.request"))
    with patch("interpretation.stages.tts._fake_attempt", side_effect=[(900, False), (150, True)]):
        result = asyncio.run(synthesize(request, timeout_ms=1000))

    assert to_json(result) == load("tts.timeout")


def test_복제_실패_시_시간이_없으면_재시도하지_않는다() -> None:
    request = TtsRequest(**load("tts.clone.request"))
    with patch("interpretation.stages.tts._fake_attempt", return_value=(1000, False)) as attempt:
        result = asyncio.run(synthesize(request, timeout_ms=1000))

    attempt.assert_called_once_with(request.voice_sample_id, request.sequence)
    assert to_json(result) == load("tts.timeout")


def test_실패_예시도_번역_결과와_모양이_같다() -> None:
    failed = load("translation.failed")

    assert to_json(TranslationResult(**failed)) == failed


def test_긴급과_취소_값을_번역_결과에_그대로_옮긴다() -> None:
    request = replace(translation_request(), is_urgent=True, is_cancel=True)

    result = asyncio.run(translate(request))

    assert (result.is_urgent, result.is_cancel) == (True, True)


def test_정해_둔_문장이_없는_언어는_실패로_알린다() -> None:
    stt = asyncio.run(transcribe(replace(stt_request(), speak_lang="ja"), b""))
    translation = asyncio.run(translate(replace(translation_request(), target_lang="ja")))

    assert (stt.text, stt.error_code) == ("", "STT_FAILED")
    assert (translation.text, translation.error_code) == ("", "TRANSLATION_FAILED")
