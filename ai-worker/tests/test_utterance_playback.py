"""말이 끝나기 전에 설정이나 연결이 바뀐 경우를 검증한다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from test_playback import PCM, room, synthesize, translation
from test_voice_playback import clone_room, default_voice, original_audio

from interpretation.playback import RoomPlayback, Synthesizer
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.voice_playback import create_voice_playback


@pytest.mark.parametrize("first", ["skip", "submit"])
def test_말끝에_다른_언어_결과가_먼저_와도_시작_언어로_보낸다(first: str) -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, sink, timeout_ms=500, max_wait_ms=100)
        try:
            start = player.capture(state)
            state.participants["p_2"]["listen_lang"] = "ja"
            await player.update(state, next_sequence=1)
            second = replace(translation(2), target_lang="ja")
            if first == "skip":
                player.skip(1, "ja", snapshot=start)
            else:
                await player.submit(replace(translation(1), target_lang="ja"), start, sequence=1)
            await player.submit(translation(1), start, sequence=1)
            await player.submit(second, player.capture(state), sequence=2)
            await player.drain()
            assert [(c.args[1].sequence, c.args[1].target_lang) for c in sink.await_args_list] == [
                (1, "en"),
                (2, "ja"),
            ]
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("case", ["허용", "철회", "청취", "마감", "시작정보없음"])
def test_인식과_번역_실패_시_원음_권한을_송출_직전_재확인한다(case: str) -> None:
    async def run() -> None:
        state, sink, render, done = room(), AsyncMock(), AsyncMock(), Mock()
        player = RoomPlayback(
            state, render, AsyncMock(), timeout_ms=500, max_wait_ms=500, on_synthesized=done
        )
        try:
            start = player.capture(state)
            allowed, heard = Mock(return_value=True), Mock(return_value=False)
            original = replace(original_audio(2, sink), allowed=allowed, already_heard=heard)
            with patch(
                "interpretation.playback.monotonic", return_value=original.play_before - 1
            ) as clock:
                if case == "시작정보없음":
                    player.skip(2, "en", original=original)
                else:
                    player.skip(2, "en", snapshot=start, original=original)
                    player.skip(2, "en", snapshot=start, original=original)
                allowed.return_value = case != "철회"
                heard.return_value = case == "청취"
                if case == "마감":
                    clock.return_value = original.play_before
                player.skip(1, "en")
                await player.drain()
            assert sink.await_count == int(case == "허용")
            if case == "허용":
                listener, request, audio = sink.await_args.args
                assert (listener, request.utterance_id, audio) == ("p_2", "u_2", original.pcm)
            done.assert_not_called()
            render.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("who", ["p_1", "p_2"])
@pytest.mark.parametrize("path", ["합성", "원음"])
def test_동일한_방_상태와_시작번호로_재접속해도_예전_발화는_버린다(who: str, path: str) -> None:
    async def run() -> None:
        state, sink, original = room(), AsyncMock(), AsyncMock()
        render = AsyncMock(side_effect=synthesize)
        player = RoomPlayback(state, render, sink, timeout_ms=500, max_wait_ms=100)
        try:
            old = player.capture(state)
            await player.update(state, next_sequence=1, reconnected={who})
            if path == "합성":
                await player.submit(translation(1), old, sequence=1)
            else:
                player.skip(1, "en", snapshot=old, original=original_audio(1, original))
            await player.submit(translation(2), player.capture(state), sequence=2)
            await player.drain()
            original.assert_not_awaited()
            assert [c.args[0].sequence for c in render.await_args_list] == [2]
            assert [c.args[1].sequence for c in sink.await_args_list] == [2]
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("phase", ["합성전", "합성중"])
def test_복제_해제_시_뒤늦은_복제음_대신_기본음만_보낸다(phase: str) -> None:
    async def run() -> None:
        state, sink, started = room(), AsyncMock(), asyncio.Event()
        state.participants["p_1"].update(voice_clone_on=True, voice_sample_id="sample")
        attempts = []

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            attempts.append(request.voice_sample_id)
            if request.voice_sample_id:
                started.set()
                try:
                    await asyncio.Event().wait()
                except asyncio.CancelledError:
                    play(b"\x04\x00")
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(state, render, sink, timeout_ms=2000, max_wait_ms=100)
        try:
            start = player.capture(state)
            pending = player.submit(
                translation(1), start, sequence=1, ready_voice_sample_ids={"sample"}
            )
            if phase == "합성중":
                pending = asyncio.create_task(pending)
                await asyncio.wait_for(started.wait(), 1)
            await player.update(room(), next_sequence=2)
            result = await pending
            await player.drain()
            assert result and result.error_code is None
            assert attempts == (["sample", None] if phase == "합성중" else [None])
            sink.assert_awaited_once()
            assert sink.await_args.args[1].voice_sample_id is None
            assert sink.await_args.args[2] == PCM
        finally:
            await player.close()

    asyncio.run(run())


def test_복제_해제로_이미_대기하는_대체_원음을_버리지_않는다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        state.participants["p_1"].update(voice_clone_on=True, voice_sample_id="sample")
        player = RoomPlayback(
            state, AsyncMock(side_effect=OSError), AsyncMock(), timeout_ms=500, max_wait_ms=500
        )
        try:
            result = await player.submit(
                translation(2),
                player.capture(state),
                sequence=2,
                ready_voice_sample_ids={"sample"},
                original=original_audio(2, sink),
            )
            assert result and result.error_code == "TTS_FAILED"
            await player.update(room(), next_sequence=3)
            player.skip(1, "en")
            await player.drain()
            sink.assert_awaited_once()
            assert sink.await_args.args[1].sequence == 2
        finally:
            await player.close()

    asyncio.run(run())


def test_한_청자가_재접속해도_drain은_다른_청자의_송출을_기다린다() -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(state.participants["p_2"], participant_id="p_3")
        started, release = asyncio.Event(), asyncio.Event()
        heard = []

        async def send(listener: str, request: TtsRequest, pcm: bytes) -> None:
            if listener == "p_3":
                started.set()
                await release.wait()
            heard.append(listener)

        player = RoomPlayback(state, synthesize, send, timeout_ms=500, max_wait_ms=5000)
        try:
            await player.submit(translation(2), player.capture(state), sequence=2)
            draining = asyncio.create_task(player.drain())
            await asyncio.sleep(0)
            await player.update(state, next_sequence=3, reconnected={"p_2"})
            player.skip(1, "en")
            await asyncio.wait_for(started.wait(), 1)
            assert not draining.done()
            release.set()
            await asyncio.wait_for(draining, 1)
            assert heard == ["p_3"]
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


def test_발화중_통역을_껐다_켜도_먼저_시작한_발화가_늦게_오면_기다린다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, sink, timeout_ms=500, max_wait_ms=1000)
        try:
            first = player.capture(state)
            state.participants["p_2"]["interpretation_on"] = False
            await player.update(state, next_sequence=1)
            state.participants["p_2"]["interpretation_on"] = True
            await player.update(state, next_sequence=2)
            await player.submit(translation(2), player.capture(state), sequence=2)
            await asyncio.sleep(0)
            await player.submit(translation(1), first, sequence=1)
            await player.drain()
            assert [c.args[1].sequence for c in sink.await_args_list] == [1, 2]
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("phase", ["기본음_합성중", "기본음_대기중"])
def test_복제_실패로_기본음_전환_후_복제를_꺼도_한번만_합성하고_보낸다(phase: str) -> None:
    async def run() -> None:
        state, sink = clone_room(), AsyncMock()
        started, release = asyncio.Event(), asyncio.Event()

        async def fallback(
            request: TtsRequest,
            play: Callable[[bytes], None],
            *,
            default: Synthesizer,
            timeout_ms: int,
        ) -> TtsResult:
            return await default(
                replace(request, voice_sample_id=None), play, timeout_ms=timeout_ms
            )

        async def fetch(text: str, speaker: str, lang: str) -> bytes:
            started.set()
            await release.wait()
            return PCM

        stream_pcm = AsyncMock(side_effect=fetch)
        clones = Mock(
            ready_ids=AsyncMock(return_value={"sample"}), synthesize=AsyncMock(side_effect=fallback)
        )
        player = create_voice_playback(
            state,
            sink,
            clones=clones,
            synthesize_default=default_voice,
            stream_pcm=stream_pcm,
            default_voice_id_for_number=lambda _: "speaker",
            timeout_ms=2000,
            max_wait_ms=2000,
        )
        try:
            task = asyncio.create_task(
                player.submit(translation(2), player.capture(state), sequence=2)
            )
            await asyncio.wait_for(started.wait(), 1)
            assert clones.synthesize.await_args.args[0].voice_sample_id == "sample"
            if phase == "기본음_대기중":
                release.set()
                await task
            off = clone_room()
            off.participants["p_1"]["voice_clone_on"] = False
            await player.update(off, next_sequence=3)
            release.set()
            await task
            player.skip(1, "en")
            await player.drain()
            stream_pcm.assert_awaited_once()
            sink.assert_awaited_once()
            assert sink.await_args.args[2] == PCM
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("reason", ["빈문장", "번역실패"])
def test_기존_submit_호출에_번역이_없으면_다음_발화가_빈_번호를_기다리지_않는다(
    reason: str,
) -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        render = AsyncMock(side_effect=synthesize)
        player = RoomPlayback(state, render, sink, timeout_ms=500, max_wait_ms=5000)
        try:
            first = (
                replace(translation(1), text=" ")
                if reason == "빈문장"
                else replace(translation(1), error_code="TRANSLATION_FAILED")
            )
            assert await player.submit(first, state, sequence=1) is None
            await player.submit(translation(2), state, sequence=2)
            await asyncio.wait_for(player.drain(), 0.5)
            render.assert_awaited_once()
            assert [c.args[1].sequence for c in sink.await_args_list] == [2]
        finally:
            await player.close()

    asyncio.run(run())
