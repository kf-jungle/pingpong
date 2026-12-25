"""번역 단계. 입출력 예시는 `contracts/stages/translation.*.json`에 있다."""

from dataclasses import dataclass

from interpretation.stages.glossary import Term


@dataclass(frozen=True)
class TranslationRequest:
    """듣는 사람마다가 아니라 필요한 언어마다 하나씩 만든다."""

    utterance_id: str
    participant_id: str
    source_lang: str
    target_lang: str
    text: str
    game: str | None
    is_urgent: bool
    is_cancel: bool
    terms: tuple[Term, ...] = ()


@dataclass(frozen=True)
class TranslationResult:
    utterance_id: str
    participant_id: str
    target_lang: str
    text: str
    is_urgent: bool
    is_cancel: bool
    duration_ms: int
    error_code: str | None


_FAKE_TEXTS = {
    "ko": "확킬하지 말고 이동하자",
    "en": "Don't confirm the kill, let's move.",
}


async def translate(request: TranslationRequest) -> TranslationResult:
    """가짜 응답이다. 원문을 보지 않고 목표 언어마다 정해 둔 문장을 돌려준다.

    긴급과 취소 값은 그대로 옮긴다. 정해 둔 문장이 없는 언어는 실패로 알린다.
    """
    text = _FAKE_TEXTS.get(request.target_lang, "")
    return TranslationResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        target_lang=request.target_lang,
        text=text,
        is_urgent=request.is_urgent,
        is_cancel=request.is_cancel,
        duration_ms=210,
        error_code=None if text else "TRANSLATION_FAILED",
    )
