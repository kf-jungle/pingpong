"""방 안에서 발화·목표 언어별로 합성 결과와 청자 기기 보고를 대조한다."""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Literal

from interpretation.stages.tts import TtsRequest, TtsResult


@dataclass
class PlaybackReport:
    """한 번의 측정에만 사용한다. 음성, 번역문, 목소리 ID는 보관하지 않는다."""

    utterance_id: str
    target_lang: str
    listeners: frozenset[str]
    synthesis_ended_at: datetime | None = field(default=None, init=False)
    error_code: str | None = field(default=None, init=False)
    played_at: dict[str, datetime] = field(default_factory=dict, init=False)
    _not_played: set[str] = field(default_factory=set, init=False)

    def synthesized(self, request: TtsRequest, result: TtsResult) -> None:
        if (
            self.synthesis_ended_at is None
            and request.utterance_id == result.utterance_id == self.utterance_id
            and request.target_lang == result.target_lang == self.target_lang
            and request.participant_id == result.participant_id
        ):
            self.synthesis_ended_at = datetime.now(UTC)
            self.error_code = result.error_code

    def device_result(
        self, listener_id: str, utterance_id: str, *, played_at: datetime | None
    ) -> None:
        """None은 기기에서 미재생을 확인했을 때만 전달한다. 무응답은 호출하지 않는다."""
        if (
            utterance_id != self.utterance_id
            or listener_id not in self.listeners
            or listener_id in self.played_at
            or listener_id in self._not_played
            or self.synthesis_ended_at is None
            or self.error_code is not None
        ):
            return
        if played_at is None:
            self._not_played.add(listener_id)
        elif played_at.utcoffset() is not None:
            self.played_at[listener_id] = played_at.astimezone(UTC)

    def status(
        self, listener_id: str
    ) -> Literal["pending", "tts_failed", "played", "not_played", "unconfirmed"]:
        if listener_id not in self.listeners:
            raise ValueError("측정 대상 청자가 아닙니다.")
        if self.synthesis_ended_at is None:
            return "pending"
        if self.error_code is not None:
            return "tts_failed"
        if listener_id in self.played_at:
            return "played"
        if listener_id in self._not_played:
            return "not_played"
        return "unconfirmed"
