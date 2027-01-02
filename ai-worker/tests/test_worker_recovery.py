"""LiveKit의 같은 참여자 ID가 새 연결로 바뀐 경우를 검증한다."""

import asyncio
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import replace
from functools import partial
from unittest.mock import AsyncMock, Mock, patch

import pytest
from livekit import rtc

from interpretation.config import Settings
from interpretation.playback import OriginalAudio
from interpretation.playout import SAMPLE_RATE_HZ
from interpretation.room_state import Participant, RoomState
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.worker import Interpreter

PCM = bytes(SAMPLE_RATE_HZ // 50 * 2)  # 한 프레임


async def _voice(
    request: TtsRequest, play: Callable[[bytes], None], *, fetch_wav: object, timeout_ms: int
) -> TtsResult:
    play(PCM)
    return TtsResult(
        request.utterance_id,
        request.participant_id,
        request.target_lang,
        SAMPLE_RATE_HZ,
        request.is_urgent,
        request.is_cancel,
        0,
        None,
    )


@asynccontextmanager
async def _call(synthesize: Callable = _voice) -> AsyncIterator[tuple[Interpreter, Mock]]:
    room = Mock()
    room.name = "r_1"
    room.remote_participants = {i: Mock(identity=i, sid=i) for i in ("speaker", "one", "two")}
    room.local_participant.attributes = {}
    room.local_participant.set_attributes = AsyncMock()
    room.local_participant.publish_track = AsyncMock(return_value=Mock(sid="track"))
    room.local_participant.unpublish_track = AsyncMock()
    participants = {
        i: Participant(i, "ko", "ko" if i == "speaker" else "en", True, False, None, "default")
        for i in room.remote_participants
    }
    leave = Mock()
    with (
        patch("interpretation.worker.inference.VAD"),
        patch("interpretation.worker.synthesize_default", synthesize),
        patch("interpretation.listener_tracks.rtc.LocalAudioTrack.create_audio_track"),
        patch(
            "interpretation.listener_tracks.rtc.AudioSource",
            side_effect=lambda rate, channels, *, queue_size_ms: Mock(
                sample_rate=rate,
                num_channels=channels,
                capture_frame=AsyncMock(),
                wait_for_playout=AsyncMock(),
                aclose=AsyncMock(),
            ),
        ),
    ):
        app = Interpreter(room, Settings("", "", "", "", "", 3, 3), leave)
        try:
            app._set_state(RoomState(1, 1, "game", None, participants, (), None))
            await _settle(app)
            async with asyncio.timeout(3):
                yield app, room
        finally:
            await app.close()
        leave.assert_not_called()


async def _settle(app: Interpreter) -> None:
    """참여자 변경이 트랙과 재생기에 반영될 때까지 기다린다. 통역 중인 말은 기다리지 않는다."""
    await asyncio.gather(*(app._tasks - app._interpreting.keys()))
    for _ in range(5):  # 재생기가 취소를 처리하고 다음 말을 시작할 차례를 준다.
        await asyncio.sleep(0)


def _say(app: Interpreter) -> None:
    speech = app._begin("speaker")
    assert speech
    app._end(speech, bytearray(PCM), time.monotonic())


@pytest.mark.parametrize("change", ["one", "speaker", "removed_speaker"])
@pytest.mark.parametrize("fallback", [False, True])
def test_late_audio_after_reconnect(change: str, fallback: bool) -> None:
    """재접속이나 명단에서 퇴장한 뒤 늦은 통역·대체 원음이 들리지 않고 다음 발화는 듣는다."""

    async def run() -> None:
        started, resume = asyncio.Event(), asyncio.Event()

        async def delayed(
            request: TtsRequest, play: Callable[[bytes], None], **options: object
        ) -> TtsResult:
            started.set()
            try:
                await resume.wait()
            finally:
                # 취소 요청 뒤에도 마지막 합성 조각이 도착할 수 있다.
                if not fallback:
                    play(PCM)
            if fallback:
                raise TimeoutError
            return await _voice(request, lambda _: None, **options)

        async with _call(delayed) as (app, room):
            first = app._tracks.sources["one", "speaker"].capture_frame
            second = app._tracks.sources["two", "speaker"].capture_frame
            with patch("interpretation.worker._to_playback_rate", return_value=PCM):
                _say(app)
                await started.wait()
                state = app._state
                assert state
                if change == "removed_speaker":
                    # 퇴장은 Redis에 반영됐지만 LiveKit이 아직 마이크와 연결을 유지한다.
                    mic = Mock(aclose=AsyncMock())
                    app._microphones["speaker"] = (Mock(), mic)
                    remaining = dict(state.participants)
                    del remaining["speaker"]
                    app._set_state(replace(state, participants=remaining))
                else:
                    room.remote_participants[change] = Mock(identity=change, sid="new")
                    app._update_listeners()
                resume.set()
                await asyncio.gather(*app._interpreting, return_exceptions=True)
                await _settle(app)
                await app._player.drain()
                first.assert_not_awaited()
                assert second.await_count == int(change == "one")
                if change == "removed_speaker":
                    app._set_state(state)
                    await _settle(app)
                    mic.aclose.assert_not_awaited()
                    assert app._microphones["speaker"][1] is mic
                    # 명단에 돌아온 화자의 말은 새 트랙으로 보내고 이전 트랙은 다시 쓰지 않는다.
                    first.assert_not_awaited()
                    second.assert_not_awaited()
                    first = app._tracks.sources["one", "speaker"].capture_frame
                    second = app._tracks.sources["two", "speaker"].capture_frame
                if change == "one":
                    # 다시 연결한 청자는 새 트랙으로 듣고 이전 트랙에는 아무것도 보내지 않는다.
                    first.assert_not_awaited()
                    assert app._tracks.sources["one", "speaker"].capture_frame is not first
                    first = app._tracks.sources["one", "speaker"].capture_frame
                    first.assert_not_awaited()
                _say(app)
                await asyncio.gather(*app._interpreting)
                await app._player.drain()
                first.assert_awaited_once()
                assert second.await_count == 1 + int(change == "one")

    asyncio.run(run())


def _queue_original(app: Interpreter, speaker: str, sequence: int) -> None:
    speech = app._begin(speaker)
    assert speech
    original = OriginalAudio(
        utterance_id=str(sequence),
        participant_id=speaker,
        pcm=PCM,
        play_before=time.monotonic() + 60,
        allowed=lambda _: True,
        already_heard=lambda _: False,
        sink=partial(app._play, "original"),
    )
    app._player.skip(sequence, "en", snapshot=speech.start, original=original)


def test_screen_share_audio_is_not_interpreted() -> None:
    """공유한 소리는 인식에 넘기지 않고, 공유가 끝나도 같은 사람의 마이크 통역은 이어진다."""

    async def run() -> None:
        with patch("interpretation.worker.rtc.AudioStream") as stream:
            async with _call() as (app, room):
                speaker = room.remote_participants["speaker"]
                speaker.kind = rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD
                listen = AsyncMock()
                with patch.object(app, "_listen", listen):
                    shared = Mock()
                    app._on_track_subscribed(
                        shared, Mock(source=rtc.TrackSource.SOURCE_SCREENSHARE_AUDIO), speaker
                    )
                    assert not app._microphones
                    stream.assert_not_called()

                    stream.return_value.aclose = AsyncMock()
                    mic = Mock()
                    app._on_track_subscribed(
                        mic, Mock(source=rtc.TrackSource.SOURCE_MICROPHONE), speaker
                    )
                    await _settle(app)
                    listen.assert_called_once()
                    app._on_track_unsubscribed(shared, Mock(), speaker)
                    assert app._microphones["speaker"][0] is mic

    asyncio.run(run())


def test_mic_disconnect_drops_only_its_sounds() -> None:
    """이전 마이크 해제는 무시하고 현재 마이크 해제 시 그 화자의 재생·대기만 버린다."""

    async def run() -> None:
        async with _call() as (app, room):
            source = app._tracks.sources["one", "speaker"]
            other = app._tracks.sources["one", "two"]
            current = Mock()
            app._microphones["speaker"] = (current, Mock(aclose=AsyncMock()))
            remote = room.remote_participants["speaker"]
            for i, speaker in enumerate(("speaker", "speaker", "two"), 1):
                _queue_original(app, speaker, i)
            pause = asyncio.Event()
            source.wait_for_playout.side_effect = pause.wait
            await _settle(app)
            source.capture_frame.assert_awaited_once()
            app._on_track_unsubscribed(Mock(), Mock(), remote)
            await _settle(app)
            source.clear_queue.assert_not_called()
            app._on_track_unsubscribed(current, Mock(), remote)
            await _settle(app)
            source.clear_queue.assert_called_once()
            pause.set()
            await app._player.drain()
            source.capture_frame.assert_awaited_once()
            other.capture_frame.assert_awaited_once()

    asyncio.run(run())


def test_listener_reconnect_clears_only_its_buffer() -> None:
    """청자가 교체되면 그 청자의 재생·대기만 비우고 다른 청자는 계속 듣는다."""

    async def run() -> None:
        async with _call() as (app, room):
            first = app._tracks.sources["one", "speaker"]
            second = app._tracks.sources["two", "speaker"]
            pause = asyncio.Event()
            first.wait_for_playout.side_effect = pause.wait
            second.wait_for_playout.side_effect = pause.wait
            for i in (1, 2):
                _queue_original(app, "speaker", i)
            await _settle(app)
            first.capture_frame.assert_awaited_once()
            room.remote_participants["one"] = Mock(identity="one", sid="new")
            app._update_listeners()
            await _settle(app)
            first.clear_queue.assert_called_once()
            second.clear_queue.assert_not_called()
            pause.set()
            await app._player.drain()
            first.capture_frame.assert_awaited_once()
            app._tracks.sources["one", "speaker"].capture_frame.assert_not_awaited()
            assert second.capture_frame.await_count == 2

    asyncio.run(run())
