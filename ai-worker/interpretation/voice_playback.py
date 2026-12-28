"""방별 복제 권한 확인과 기본음 합성을 청자별 재생기에 연결한다."""

from collections.abc import Callable, Set
from functools import partial
from typing import Protocol

from interpretation.playback import Completion, RoomPlayback, Sink, Synthesizer
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.qwen_voice import FetchWav, StreamPcm
from interpretation.stages.tts import TtsRequest, TtsResult


class DefaultVoice(Protocol):
    async def __call__(
        self,
        request: TtsRequest,
        play: Callable[[bytes], None],
        *,
        fetch_wav: FetchWav,
        stream_pcm: StreamPcm | None = None,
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
    stream_pcm: StreamPcm | None = None,
) -> RoomPlayback:
    """clones는 해당 방의 인스턴스다. 기본음도 재실·동의 확인을 거쳐야 한다.

    stream_pcm을 넘기면 기본음을 만들어지는 대로 재생하고, 없으면 fetch_wav의 완성된 음성을 쓴다.
    """
    streaming = {"stream_pcm": stream_pcm} if stream_pcm else {}

    async def default(
        request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
    ) -> TtsResult:
        # 복제 실패 뒤 기본음이 시작되면 복제 철회로 같은 문장을 재합성하지 않는다.
        player.use_default_voice(request)
        return await synthesize_default(
            request, play, fetch_wav=fetch_wav, timeout_ms=timeout_ms, **streaming
        )

    player = RoomPlayback(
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
    return player
