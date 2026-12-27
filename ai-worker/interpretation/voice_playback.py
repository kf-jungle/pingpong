"""방별 복제 권한 확인과 기본음 합성을 청자별 재생기에 연결한다."""

from collections.abc import Awaitable, Callable, Set
from functools import partial
from typing import Protocol

from interpretation.playback import Completion, RoomPlayback, Sink, Synthesizer
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.tts import TtsRequest, TtsResult

type FetchWav = Callable[[str, str, str], Awaitable[bytes]]


class DefaultVoice(Protocol):
    async def __call__(
        self,
        request: TtsRequest,
        play: Callable[[bytes], None],
        *,
        fetch_wav: FetchWav,
        timeout_ms: int,
    ) -> TtsResult: ...


class VoiceClones(Protocol):
    async def ready_ids(
        self, participant_id: str, sample_id: str, *, timeout_ms: int
    ) -> Set[str]: ...

    async def synthesize(
        self,
        request: TtsRequest,
        play: Callable[[bytes], None],
        *,
        default: Synthesizer,
        timeout_ms: int,
    ) -> TtsResult: ...


def create_voice_playback(
    snapshot: RoomSnapshot,
    sink: Sink,
    *,
    clones: VoiceClones,
    synthesize_default: DefaultVoice,
    fetch_wav: FetchWav,
    default_voice_id_for_number: Callable[[int], str],
    timeout_ms: int,
    max_wait_ms: int,
    next_sequence: int = 1,
    on_synthesized: Completion | None = None,
) -> RoomPlayback:
    """clones는 해당 방의 인스턴스다. 기본음도 재실·동의 확인을 거쳐야 한다."""
    default = partial(synthesize_default, fetch_wav=fetch_wav)
    return RoomPlayback(
        snapshot,
        partial(clones.synthesize, default=default),
        sink,
        ready_ids=clones.ready_ids,
        default_voice_for_number=default_voice_id_for_number,
        timeout_ms=timeout_ms,
        max_wait_ms=max_wait_ms,
        next_sequence=next_sequence,
        on_synthesized=on_synthesized,
    )
