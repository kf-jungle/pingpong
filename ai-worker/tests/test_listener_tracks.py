"""말한 사람별 통역음 트랙이 방 상태를 따라 생기고 없어지는지 확인한다."""

import asyncio
import time
from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

import pytest

from interpretation.listener_tracks import AGENT_ID, ListenerTracks
from interpretation.playout import TrackKey
from interpretation.room_state import RoomState
from interpretation.stages.glossary import Term
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.worker import Interpreter
from tests.test_worker_recovery import PCM, _call, _say, _settle, _voice


def _change(app: Interpreter, participant_id: str, **settings: object) -> None:
    """API 서버가 Redis에 저장한 설정 변경을 워커가 읽은 상황을 만든다."""
    state = app._state
    assert isinstance(state, RoomState)
    person = replace(state.participants[participant_id], **settings)
    app._set_state(
        replace(
            state,
            version=state.version + 1,
            participants=state.participants | {participant_id: person},
        )
    )


async def _speech(request: TtsRequest, play: Callable[[bytes], None], **_: object) -> TtsResult:
    return await _voice(request, play, fetch_wav=None, timeout_ms=0)


async def _wait_withdrawn(app: Interpreter, key: TrackKey) -> None:
    async with asyncio.timeout(2):
        while key in app._tracks.sources:  # noqa: ASYNC110 - 워커가 트랙을 거둔 시점은 알려 주지 않는다.
            await asyncio.sleep(0.01)


def test_language_decides_which_pairs_have_tracks() -> None:
    """언어가 다른 조합에만 트랙이 있고, 청자는 자기 트랙만 받는다."""

    async def run() -> None:
        async with _call() as (app, room):
            # 모두 한국어로 말하고 one과 two만 영어로 듣는다.
            assert app._tracks.sources.keys() == {
                ("one", "speaker"),
                ("one", "two"),
                ("two", "speaker"),
                ("two", "one"),
            }
            _change(app, "speaker", listen_lang="ja")
            await _settle(app)
            assert {key for key in app._tracks.sources if key[0] == "speaker"} == {
                ("speaker", "one"),
                ("speaker", "two"),
            }
            # 말하는 언어를 바꾸면 영어로 듣는 사람에게는 통역할 것이 없어진다.
            _change(app, "speaker", speak_lang="en")
            await _settle(app)
            assert not {key for key in app._tracks.sources if key[1] == "speaker"}
            call = room.local_participant.set_track_subscription_permissions.call_args
            assert call.kwargs["allow_all_participants"] is False
            allowed = {
                p.participant_identity: len(p.allowed_track_sids)
                for p in call.kwargs["participant_permissions"]
            }
            assert allowed == {"speaker": 2, "one": 1, "two": 1}

    asyncio.run(run())


@pytest.mark.parametrize("changed", ["listener", "speaker"])
def test_language_change_finishes_started_speech(changed: str) -> None:
    """합성 중에 언어가 같아져도 시작한 말은 끝까지 들려준 뒤 트랙을 거둔다."""

    async def run() -> None:
        started, resume = asyncio.Event(), asyncio.Event()

        async def delayed(
            request: TtsRequest, play: Callable[[bytes], None], **options: object
        ) -> TtsResult:
            started.set()
            await resume.wait()
            return await _speech(request, play)

        async with _call(delayed) as (app, _):
            source = app._tracks.sources["one", "speaker"]
            _say(app)
            await started.wait()
            if changed == "listener":
                _change(app, "one", listen_lang="ko")
            else:
                _change(app, "speaker", speak_lang="en")
            await _settle(app)
            assert app._tracks.sources.get(("one", "speaker")) is source
            resume.set()
            await asyncio.gather(*app._interpreting)
            await app._player.drain()
            source.capture_frame.assert_awaited_once()
            # 남겨 두면 언어가 바뀐 것을 모르는 브라우저가 원음을 켜지 않아 아무 소리도 안 들린다.
            await _wait_withdrawn(app, ("one", "speaker"))
            assert (("two", "speaker") in app._tracks.sources) is (changed == "listener")

            _say(app)
            await asyncio.gather(*app._interpreting)
            await app._player.drain()
            source.capture_frame.assert_awaited_once()

    asyncio.run(run())


def test_language_change_waits_for_speech_in_progress() -> None:
    """아직 말하는 중에 언어가 같아져도 그 말의 통역을 들려준 뒤 거둔다."""

    async def run() -> None:
        async with _call(_speech) as (app, _):
            source = app._tracks.sources["one", "speaker"]
            speech = app._begin("speaker")
            assert speech
            _change(app, "one", listen_lang="ko")
            await asyncio.sleep(0.3)
            assert app._tracks.sources.get(("one", "speaker")) is source
            app._end(speech, bytearray(PCM), time.monotonic())
            await asyncio.gather(*app._interpreting)
            await app._player.drain()
            source.capture_frame.assert_awaited_once()
            await _wait_withdrawn(app, ("one", "speaker"))

    asyncio.run(run())


def test_turning_off_interpretation_stops_at_once() -> None:
    """통역을 끈 사람에게는 하던 말도 바로 멈추고, 다시 켜면 새 트랙으로 보낸다."""

    async def run() -> None:
        async with _call(_speech) as (app, _):
            first = app._tracks.sources["one", "speaker"]
            second = app._tracks.sources["two", "speaker"]
            speech = app._begin("speaker")
            assert speech
            _change(app, "one", interpretation_on=False)
            await _settle(app)
            assert not {key for key in app._tracks.sources if key[0] == "one"}
            _change(app, "one", interpretation_on=True)
            await _settle(app)
            again = app._tracks.sources["one", "speaker"]
            app._end(speech, bytearray(PCM), time.monotonic())
            await asyncio.gather(*app._interpreting)
            await app._player.drain()
            # 끄기 전에 쓰던 트랙으로는 더 보내지 않는다. 그 말의 통역은 새 트랙으로 한 번 나간다.
            first.capture_frame.assert_not_awaited()
            again.capture_frame.assert_awaited_once()
            _say(app)
            await asyncio.gather(*app._interpreting)
            await app._player.drain()
            assert again.capture_frame.await_count == 2
            assert second.capture_frame.await_count == 2

    asyncio.run(run())


def test_speaker_leaving_the_call_withdraws_its_tracks() -> None:
    """통화에서 나간 화자의 트랙은 하던 말을 기다리지 않고 거두고 다른 화자의 트랙은 둔다."""

    async def run() -> None:
        async with _call() as (app, room):
            kept = app._tracks.sources["one", "two"]
            assert app._begin("speaker")
            del room.remote_participants["speaker"]
            app._update_listeners()
            await _settle(app)
            assert not {key for key in app._tracks.sources if key[1] == "speaker"}
            assert app._tracks.sources["one", "two"] is kept

    asyncio.run(run())


def test_game_change_applies_while_tracks_are_being_added() -> None:
    """들어오는 사람의 트랙을 만드는 중에 게임이 바뀌어도, 다음 말은 새 게임과 용어를 쓴다."""

    async def run() -> None:
        async with _call(_speech) as (app, room):
            publishing, resume = asyncio.Event(), asyncio.Event()

            async def slow(*_: object) -> Mock:
                publishing.set()
                await resume.wait()
                return Mock(sid="track")

            room.local_participant.publish_track = slow
            _change(app, "speaker", listen_lang="ja")
            await publishing.wait()
            state = app._state
            assert state
            term = Term("t_1", "DEFAULT", "궁", "ko", {"en": "ult"})
            app._set_state(
                replace(
                    state,
                    version=state.version + 1,
                    glossary_version=2,
                    game="overwatch2",
                    terms=(term,),
                )
            )
            speech = app._begin("speaker")
            assert speech
            assert (speech.room.game, speech.room.terms) == ("overwatch2", (term,))
            assert speech.room.glossary_version == 2
            # 트랙이 아직 없는 설정으로 바꾸면 재생기가 보낼 곳을 찾지 못한다.
            assert speech.room.participants["speaker"].listen_lang == "ko"

            # 방 상태가 잠시 사라지면 전처럼 새 말을 받지 않는다.
            app._set_state(None)
            assert app._begin("speaker") is None
            resume.set()
            await _settle(app)

    asyncio.run(run())


def test_reply_track_is_allowed_only_to_its_listener() -> None:
    """음성 명령의 답 트랙을 더해도 통역음 권한이 그대로이고, 답은 그 사람만 받는다."""

    async def run() -> None:
        room = Mock()
        room.local_participant.publish_track = AsyncMock(
            side_effect=[Mock(sid="speech"), Mock(sid="reply"), Mock(sid="other")]
        )
        with (
            patch("interpretation.listener_tracks.rtc.AudioSource"),
            patch(
                "interpretation.listener_tracks.rtc.LocalAudioTrack.create_audio_track"
            ) as create,
        ):
            tracks = ListenerTracks(room)
            for key in (("one", "two"), ("one", AGENT_ID), ("two", "one")):
                await tracks.publish({key})
        # 브라우저는 이 이름으로 자기 답을 찾는다.
        assert [call.args[0] for call in create.call_args_list] == [
            "interpretation:one:two",
            "agent:one",
            "interpretation:two:one",
        ]
        call = room.local_participant.set_track_subscription_permissions.call_args
        assert call.kwargs["allow_all_participants"] is False
        assert {
            p.participant_identity: list(p.allowed_track_sids)
            for p in call.kwargs["participant_permissions"]
        } == {"one": ["speech", "reply"], "two": ["other"]}

    asyncio.run(run())


def test_waiting_for_subscription_ends_in_time() -> None:
    """브라우저가 답 트랙을 받지 않아도 정한 시간만 기다린다. 없는 트랙은 기다리지 않는다."""

    async def run() -> None:
        room = Mock()
        never = Mock(sid="reply", wait_for_subscription=asyncio.Event().wait)
        room.local_participant.publish_track = AsyncMock(return_value=never)
        with (
            patch("interpretation.listener_tracks.rtc.AudioSource"),
            patch("interpretation.listener_tracks.rtc.LocalAudioTrack.create_audio_track"),
        ):
            tracks = ListenerTracks(room)
            await tracks.publish({("one", AGENT_ID)})
        async with asyncio.timeout(1):
            await tracks.wait_subscribed(("one", AGENT_ID), 0.01)
            await tracks.wait_subscribed(("two", AGENT_ID), 60)

    asyncio.run(run())
