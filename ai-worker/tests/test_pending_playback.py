"""재생 전후에 복제를 끄거나 화자가 재접속해도 청자별 순서를 지킨다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from time import monotonic
from unittest.mock import AsyncMock, Mock, patch

import pytest
from test_playback import room, synthesize, translation
from test_voice_playback import original_audio

from interpretation.playback import RoomPlayback
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.tts import TtsRequest, TtsResult


def enabled() -> RoomSnapshot:
    state = room()
    state.participants["p_1"].update(voice_clone_on=True, voice_sample_id="sample")
    return state


def test_재생을_시작한_청자는_반복하지_않고_기다리는_두_청자만_기본음을_공유한다() -> None:
    async def run() -> None:
        state, off = enabled(), room()
        for snapshot in (state, off):
            for key in ("p_3", "p_4"):
                snapshot.participants[key] = dict(snapshot.participants["p_2"], participant_id=key)
        started, release = asyncio.Event(), asyncio.Event()
        heard = []

        async def send(key: str, request: TtsRequest, pcm: bytes) -> None:
            if request.sequence == 2:
                heard.append((key, request.voice_sample_id))
                started.set()
            if key != "p_2" or request.sequence == 2:
                await release.wait()

        render = AsyncMock(side_effect=synthesize)
        done = Mock()
        player = RoomPlayback(
            state, render, send, timeout_ms=1000, max_wait_ms=2000, on_synthesized=done
        )
        try:
            await player.submit(
                translation(2), state, sequence=2, ready_voice_sample_ids={"sample"}
            )
            await player.submit(translation(1), state, sequence=1)
            await asyncio.wait_for(started.wait(), 1)
            await player.update(off, next_sequence=3)
            release.set()
            await asyncio.wait_for(player.drain(), 1)
            assert [c.args[0].sequence for c in done.call_args_list] == [2, 1]
            assert sorted(heard) == [("p_2", "sample"), ("p_3", None), ("p_4", None)]
            assert [
                c.args[0].voice_sample_id for c in render.await_args_list if c.args[0].sequence == 2
            ] == ["sample", None]
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("case", ["허용", "권한철회", "이미들음", "마감", "화자재접속"])
def test_대체_합성이_실패하면_최초_원음만_차례가_왔을_때_다시_확인한다(case: str) -> None:
    async def run() -> None:
        state, sink, original_sink = enabled(), AsyncMock(), AsyncMock()
        allowed, heard = Mock(return_value=True), Mock(return_value=False)
        original = replace(original_audio(2, original_sink), allowed=allowed, already_heard=heard)

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.voice_sample_id is None:
                raise OSError
            return await synthesize(request, play, timeout_ms=timeout_ms)

        failed = asyncio.Event()
        reports = []

        def done(request: TtsRequest, result: TtsResult) -> None:
            reports.append((request.sequence, result.error_code))
            if result.error_code:
                failed.set()

        player = RoomPlayback(
            state, render, sink, timeout_ms=1000, max_wait_ms=2000, on_synthesized=done
        )
        try:
            with patch("interpretation.playback.monotonic", return_value=monotonic()) as clock:
                await player.submit(
                    translation(2),
                    state,
                    sequence=2,
                    ready_voice_sample_ids={"sample"},
                    original=original,
                )
                if case == "화자재접속":
                    await player.update(state, next_sequence=3, reconnected={"p_1"})
                await player.update(room(), next_sequence=3)
                await asyncio.wait_for(failed.wait(), 1)
                assert reports == [(2, None), (2, "TTS_FAILED")]
                allowed.return_value = case != "권한철회"
                heard.return_value = case == "이미들음"
                if case == "마감":
                    clock.return_value = original.play_before
                player.skip(1, "en")
                await asyncio.wait_for(player.drain(), 1)
            sink.assert_not_awaited()
            assert original_sink.await_count == int(case == "허용")
            if case == "허용":
                key, request, pcm = original_sink.await_args.args
                assert (key, request.sequence, pcm) == ("p_2", 2, original.pcm)
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("cancel", [True, False])
def test_drain_도중_기본음_교체가_시작되면_완료_또는_취소까지_기다린다(cancel: bool) -> None:
    async def run() -> None:
        state, sink = enabled(), AsyncMock()
        started, release = asyncio.Event(), asyncio.Event()

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.voice_sample_id is None:
                started.set()
                await release.wait()
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(state, render, sink, timeout_ms=2000, max_wait_ms=2000)
        try:
            await player.submit(
                translation(2), state, sequence=2, ready_voice_sample_ids={"sample"}
            )
            draining = asyncio.create_task(player.drain())
            await asyncio.sleep(0)
            await player.update(room(), next_sequence=3)
            await asyncio.wait_for(started.wait(), 1)
            player.skip(1, "en")
            assert not draining.done()
            if cancel:
                player.cancel("u_2")
            else:
                release.set()
            await asyncio.wait_for(draining, 1)
            assert sink.await_count == int(not cancel)
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


def test_화자_재접속은_다른_청자의_완성된_합성음만_남긴다() -> None:
    async def run() -> None:
        state, sink, original_sink = room(), AsyncMock(), AsyncMock()
        started = asyncio.Event()

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 4:
                started.set()
                await asyncio.Event().wait()
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(state, render, sink, timeout_ms=2000, max_wait_ms=2000)
        try:
            start = player.capture(state)
            await player.submit(translation(2), start, sequence=2)
            reply = replace(translation(5), participant_id="p_2", target_lang="ko")
            await player.submit(reply, player.capture(state), sequence=5)
            player.skip(
                3, "en", snapshot=player.capture(state), original=original_audio(3, original_sink)
            )
            pending = asyncio.create_task(
                player.submit(translation(4), player.capture(state), sequence=4)
            )
            await asyncio.wait_for(started.wait(), 1)
            await player.update(state, next_sequence=6, reconnected={"p_1"})
            assert await asyncio.wait_for(pending, 1) is None
            player.skip(1, "en")
            await asyncio.wait_for(player.drain(), 1)
            original_sink.assert_not_awaited()
            assert [(c.args[0], c.args[1].sequence) for c in sink.await_args_list] == [("p_2", 2)]
        finally:
            await player.close()

    asyncio.run(run())
