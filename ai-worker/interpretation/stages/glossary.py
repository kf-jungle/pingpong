"""STT와 번역이 함께 쓰는 용어. Redis 용어집의 `terms`와 같은 모양이다."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Term:
    term_id: str
    layer: str
    source_text: str
    source_lang: str
    translations: dict[str, str]
