"""음성 인식 단계. 입출력 예시는 `contracts/stages/stt.*.json`에 있다."""

from dataclasses import dataclass

from interpretation.stages.glossary import Term


@dataclass(frozen=True)
class SttRequest:
    utterance_id: str
    participant_id: str
    speak_lang: str
    is_final: bool
    terms: tuple[Term, ...] = ()


@dataclass(frozen=True)
class Word:
    """시각은 그 발화의 소리가 시작된 때를 0으로 센다."""

    text: str
    start_ms: int
    end_ms: int


@dataclass(frozen=True)
class SttResult:
    utterance_id: str
    participant_id: str
    speak_lang: str
    is_final: bool
    text: str
    words: tuple[Word, ...]
    is_urgent: bool
    is_cancel: bool
    duration_ms: int
    error_code: str | None


_FAKE_WORDS = {
    "ko": (Word("확킬하지", 120, 640), Word("말고", 660, 910), Word("이동하자", 980, 1520)),
    "en": (
        Word("Don't", 100, 320),
        Word("confirm", 340, 700),
        Word("the", 710, 790),
        Word("kill,", 800, 1080),
        Word("let's", 1200, 1400),
        Word("move.", 1420, 1760),
    ),
}


async def transcribe(request: SttRequest, audio: bytes) -> SttResult:
    """가짜 응답이다. 소리와 용어를 쓰지 않고 언어마다 정해 둔 문장을 돌려준다.

    중간 인식에는 앞 두 단어만 준다. 정해 둔 문장이 없는 언어는 실패로 알린다.
    """
    words = _FAKE_WORDS.get(request.speak_lang, ())
    if not request.is_final:
        words = words[:2]
    return SttResult(
        utterance_id=request.utterance_id,
        participant_id=request.participant_id,
        speak_lang=request.speak_lang,
        is_final=request.is_final,
        text=" ".join(word.text for word in words),
        words=words,
        is_urgent=False,
        is_cancel=False,
        duration_ms=180,
        error_code=None if words else "STT_FAILED",
    )
