"""화자별 기본 목소리 배정과 합성 모듈(TTS) 전달용 목소리 선택."""

from collections.abc import Collection, Mapping
from dataclasses import dataclass
from typing import Any

from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, build_tts_request

DEFAULT_VOICE_POOL: tuple[str, ...] = (
    "default_01",
    "default_02",
    "default_03",
    "default_04",
)


@dataclass(frozen=True)
class SpeakerVoices:
    voice_sample_id: str | None
    default_voice_id: str


def default_voice_id_for_number(participant_number: int) -> str:
    """참여자 번호(1부터 시작)에 대응하는 기본 목소리 ID를 돌려준다.

    4인 이하에서는 default_01~default_04가 겹치지 않고, 5번 이상은 풀을 순환한다.
    """
    if (
        not isinstance(participant_number, int)
        or isinstance(participant_number, bool)
        or participant_number < 1
    ):
        raise ValueError("참여자 번호는 1 이상의 정수여야 합니다.")
    return DEFAULT_VOICE_POOL[(participant_number - 1) % len(DEFAULT_VOICE_POOL)]


class DefaultVoiceRegistry:
    """방 안에서 같은 화자가 재접속해도 동일한 기본 목소리 ID를 유지한다."""

    def __init__(self) -> None:
        self._by_room: dict[str, dict[str, str]] = {}

    def resolve(
        self,
        room_id: str,
        participant_id: str,
        *,
        participant_number: int | None = None,
        assigned_voice_id: str | None = None,
    ) -> str:
        room_voices = self._by_room.setdefault(room_id, {})
        existing = room_voices.get(participant_id)
        if existing is not None:
            return existing

        if assigned_voice_id is not None and assigned_voice_id.strip():
            voice_id = assigned_voice_id.strip()
        elif participant_number is not None:
            voice_id = default_voice_id_for_number(participant_number)
        else:
            raise ValueError("기본 목소리 ID나 참여자 번호 중 하나가 필요합니다.")

        room_voices[participant_id] = voice_id
        return voice_id

    def clear_room(self, room_id: str) -> None:
        """방이 끝나면 화자별 기본 목소리 매핑을 정리한다."""
        self._by_room.pop(room_id, None)


def select_speaker_voices(
    participant: Mapping[str, Any],
    *,
    room_id: str | None = None,
    registry: DefaultVoiceRegistry | None = None,
    ready_voice_sample_ids: Collection[str] | None = None,
) -> SpeakerVoices:
    """방 상태의 참여자 정보에서 합성 모듈에 넘길 복제·기본 목소리 ID를 고른다.

    복제가 꺼져 있거나, 샘플이 없거나, 준비가 끝나지 않았으면 voice_sample_id를 None으로 보내
    처음부터 화자별 기본 목소리로 합성하게 한다(docs/api/tts-voice.md V5).
    """
    raw_default = participant.get("default_voice_id")
    assigned = raw_default if isinstance(raw_default, str) and raw_default.strip() else None
    number = participant.get("number")
    participant_number = (
        number if isinstance(number, int) and not isinstance(number, bool) else None
    )

    if registry is not None and room_id is not None:
        participant_id = participant.get("participant_id")
        if not isinstance(participant_id, str) or not participant_id.strip():
            raise ValueError("참여자 ID가 올바르지 않습니다.")
        default_voice_id = registry.resolve(
            room_id,
            participant_id,
            participant_number=participant_number,
            assigned_voice_id=assigned,
        )
    elif assigned is not None:
        default_voice_id = assigned.strip()
    elif participant_number is not None:
        default_voice_id = default_voice_id_for_number(participant_number)
    else:
        raise ValueError("화자의 기본 목소리 ID를 정할 수 없습니다.")

    voice_clone_on = participant.get("voice_clone_on") is True
    raw_sample = participant.get("voice_sample_id")
    sample_id = raw_sample.strip() if isinstance(raw_sample, str) and raw_sample.strip() else None
    # 방 상태에 샘플 ID가 있어도 복제 준비가 확인되기 전에는 기본 목소리를 사용한다.
    can_use_clone = (
        voice_clone_on
        and sample_id is not None
        and ready_voice_sample_ids is not None
        and sample_id in ready_voice_sample_ids
    )
    selected_sample = sample_id if can_use_clone else None

    return SpeakerVoices(
        voice_sample_id=selected_sample,
        default_voice_id=default_voice_id,
    )


def build_speaker_tts_request(
    translation: TranslationResult,
    snapshot: RoomSnapshot,
    *,
    sequence: int,
    registry: DefaultVoiceRegistry | None = None,
    ready_voice_sample_ids: Collection[str] | None = None,
) -> TtsRequest | None:
    """번역 결과와 방 스냅샷에서 화자의 목소리를 연결해 TTS 합성 요청을 만든다."""
    participant = snapshot.participants.get(translation.participant_id)
    if participant is None:
        raise ValueError(f"방 상태에 화자가 없습니다: {translation.participant_id}")

    voices = select_speaker_voices(
        participant,
        room_id=snapshot.room_id,
        registry=registry,
        ready_voice_sample_ids=ready_voice_sample_ids,
    )
    return build_tts_request(
        translation,
        sequence=sequence,
        voice_sample_id=voices.voice_sample_id,
        default_voice_id=voices.default_voice_id,
    )
