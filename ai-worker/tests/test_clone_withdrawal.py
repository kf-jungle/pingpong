"""트랙 생성과 복제 동의 철회가 겹칠 때의 송출을 확인한다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, Mock

from interpretation.stages.tts import TtsRequest, TtsResult
from tests.test_listener_tracks import _change, _speech
from tests.test_playback import translation
from tests.test_worker_recovery import PCM, _call, _settle


def test_clone_withdrawal_during_track_publish() -> None:
    """새 청자의 트랙 생성 중 복제를 끄면 이미 대기하던 말도 기본음으로만 보낸다."""

    async def run() -> None:
        async with _call() as (app, room):
            _change(app, "speaker", voice_clone_on=True, voice_sample_id="vs_1")
            await _settle(app)
            player = app._player
            player._ready_ids = AsyncMock(return_value={"vs_1"})

            async def render(
                request: TtsRequest, play: Callable[[bytes], None], **options: object
            ) -> TtsResult:
                data = b"\x01" * len(PCM) if request.voice_sample_id else PCM
                return await _speech(request, lambda _: play(data), **options)

            player._synthesize = AsyncMock(side_effect=render)
            utterance = replace(translation(2), participant_id="speaker", target_lang="en")
            await player.submit(utterance, player._snapshot, sequence=2)
            assert player._synthesize.await_args.args[0].voice_sample_id == "vs_1"
            started, resume = asyncio.Event(), asyncio.Event()

            async def publish(*args: object, **kwargs: object) -> Mock:
                started.set()
                await resume.wait()
                return Mock(sid="new")

            room.local_participant.publish_track.side_effect = publish
            room.remote_participants["new"] = Mock(identity="new", sid="new")
            state = app._state
            new = replace(state.participants["one"], participant_id="new")
            app._set_state(
                replace(
                    state, version=state.version + 1, participants=state.participants | {"new": new}
                )
            )
            await started.wait()
            try:
                _change(app, "speaker", voice_clone_on=False, voice_sample_id=None)
                player.skip(1, "en")
                await player.drain()
                for listener in ("one", "two"):
                    capture = app._tracks.sources[listener, "speaker"].capture_frame
                    capture.assert_awaited_once()
                    assert bytes(capture.await_args.args[0].data) == PCM
                assert player._synthesize.await_args.args[0].voice_sample_id is None
            finally:
                resume.set()
            await _settle(app)
            assert not player._snapshot.participants["speaker"]["voice_clone_on"]

    asyncio.run(run())
