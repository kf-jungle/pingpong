import asyncio
import json
from dataclasses import asdict, replace
from pathlib import Path

from interpretation.stages.glossary import Term
from interpretation.stages.stt import SttRequest, transcribe
from interpretation.stages.translation import TranslationRequest, TranslationResult, translate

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
