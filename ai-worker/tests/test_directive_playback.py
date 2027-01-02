"""PP-43의 합성·송출 순서와 청자별 대기 취소를 실제 재생기에 주입해 확인한다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from test_playback import PCM, room, synthesize, translation
from test_voice_playback import original_audio

from interpretation.playback import RoomPlayback, priority_key
from interpretation.stages.tts import PLAYABLE_BYTES, SpeechStream, TtsRequest, TtsResult


def test_긴급도_발화_구간_순으로_비교한다() -> None:
    assert priority_key(False, 1) == (1, 1, 0)
    assert priority_key(True, 2, 3) == (0, 2, 3)
    assert priority_key(True, 2, 3) < priority_key(True, 3) < priority_key(False, 1)


def test_함께_준비된_합성과_송출은_화자별_앞말을_지키고_긴급부터_병렬로_시작한다() -> None:
    async def run() -> None:
        state = room()
        for key in ("p_3", "p_4"):
            state.participants[key] = dict(state.participants["p_1"], participant_id=key)
        calls = [
            replace(translation(2), is_urgent=False),
            replace(translation(3), is_urgent=True),
            replace(translation(4), participant_id="p_3", is_urgent=True),
            replace(translation(5), participant_id="p_4", is_urgent=True),
        ]
        rendering, release = asyncio.Event(), asyncio.Event()
        started: list[int] = []

        async def render(
            request: TtsRequest, play: Callable[[bytes], bool], *, timeout_ms: int
        ) -> TtsResult:
            started.append(request.sequence)
            if len(started) == len(calls):
                rendering.set()
            await release.wait()
            return await synthesize(request, play, timeout_ms=timeout_ms)

        sink = AsyncMock()
        player = RoomPlayback(state, render, sink, timeout_ms=2000, max_wait_ms=2000)
        try:
            # 앞 번호가 비어 있을 때 먼저 준비된 긴급 발화도 기다려야 한다.
            tasks = [
                asyncio.create_task(player.submit(calls[n - 2], state, sequence=n))
                for n in (3, 2, 5, 4)
            ]
            await asyncio.wait_for(rendering.wait(), 1)
            assert started == [4, 5, 2, 3]
            release.set()
            await asyncio.gather(*tasks)
            sink.assert_not_called()
            assert player.is_pending("u_4")
            player.skip(1, "en")
            await asyncio.wait_for(player.drain(), 1)
            assert [c.args[1].sequence for c in sink.await_args_list] == [4, 5, 2, 3]
            assert not player.is_pending("u_4")
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


def test_합성중_취소하면_늦은_조각과_중복_제출을_버리고_다음_발화를_보낸다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        started = asyncio.Event()
        late: list[bool] = []

        async def render(
            request: TtsRequest, play: Callable[[bytes], bool], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 1:
                started.set()
                try:
                    await asyncio.Event().wait()
                except asyncio.CancelledError:
                    late.append(play(bytes(PLAYABLE_BYTES)))
                    raise
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(state, render, sink, timeout_ms=2000, max_wait_ms=2000)
        try:
            task = asyncio.create_task(player.submit(translation(1), state, sequence=1))
            await asyncio.wait_for(started.wait(), 1)
            for key in ("", " ", "unknown"):
                player.cancel_pending(key)
                assert not player.is_pending(key)
            assert player.is_pending("u_1")
            player.cancel_pending("u_1")
            player.cancel_pending("u_1")
            assert not player.is_pending("u_1")
            assert await asyncio.wait_for(task, 1) is None
            assert await player.submit(translation(1), state, sequence=1) is None
            await player.submit(translation(2), state, sequence=2)
            await asyncio.wait_for(player.drain(), 1)
            assert late == [False]
            sink.assert_awaited_once()
            assert sink.await_args.args[1].sequence == 2
        finally:
            await player.close()

    asyncio.run(run())


def test_배속_변환_중인_발화는_아직_송출되지_않아서_취소한다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, sink, timeout_ms=1000, max_wait_ms=2000)
        converting = asyncio.Event()

        async def convert(*args: object) -> None:
            converting.set()
            await asyncio.Event().wait()

        try:
            await player.submit(replace(translation(2), is_urgent=False), state, sequence=2)
            with (
                patch("interpretation.playback._HEAVY_BACKLOG_SECONDS", 0),
                patch("interpretation.playback.asyncio.to_thread", return_value=None) as speed,
            ):
                speed.side_effect = convert
                player.skip(1, "en")
                await asyncio.wait_for(converting.wait(), 1)
                assert player.is_pending("u_2")
                player.cancel_pending("u_2")
                await asyncio.wait_for(player.drain(), 1)
                assert not player.is_pending("u_2")
                sink.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("failure, reconnect", [(False, False), (True, False), (False, True)])
def test_공유_합성은_듣고_있는_청자만_끝까지_보내고_취소한_말의_원음도_막는다(
    failure: bool,
    reconnect: bool,
) -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(state.participants["p_2"], participant_id="p_3")
        ready, finish, release = asyncio.Event(), asyncio.Event(), asyncio.Event()
        first, complete = asyncio.Event(), asyncio.Event()
        original_sink = AsyncMock()
        heard: list[str] = []

        async def render(
            request: TtsRequest, play: Callable[[bytes], bool], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 2:
                assert play(bytes(PLAYABLE_BYTES))
                await finish.wait()
                if failure:
                    raise OSError
            return await synthesize(request, play, timeout_ms=timeout_ms)

        async def send(key: str, request: TtsRequest, pcm: bytes | SpeechStream) -> None:
            if request.sequence == 1 and key == "p_2":
                first.set()
                await release.wait()
            if request.sequence == 2:
                heard.append(key)
                ready.set()
                await release.wait()
                assert isinstance(pcm, SpeechStream)
                assert pcm.ended and pcm.failed == failure
                if not failure:
                    assert len(pcm.pcm) == PLAYABLE_BYTES + len(PCM)
                complete.set()

        player = RoomPlayback(state, render, send, timeout_ms=2000, max_wait_ms=2000)
        try:
            await player.submit(translation(1), state, sequence=1)
            await asyncio.wait_for(first.wait(), 1)
            task = asyncio.create_task(
                player.submit(
                    translation(2), state, sequence=2, original=original_audio(2, original_sink)
                )
            )
            await asyncio.wait_for(ready.wait(), 1)
            player.cancel_pending("u_2")
            if reconnect:
                await player.update(state, next_sequence=3, reconnected={"p_2"})
                assert await player.submit(translation(2), state, sequence=2) is None
            assert player.is_pending("u_2")
            finish.set()
            await asyncio.wait_for(task, 1)
            release.set()
            await asyncio.wait_for(player.drain(), 1)
            assert heard == ["p_3"] and complete.is_set()
            original_sink.assert_not_awaited()
            assert not player.is_pending("u_2")
        finally:
            finish.set()
            release.set()
            await player.close()

    asyncio.run(run())


def test_청자_재접속은_긴급_대기를_지우고_이전_세션의_결과를_막는다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, sink, timeout_ms=1000, max_wait_ms=2000)
        try:
            start = player.capture(state)
            urgent = replace(translation(2), is_urgent=True)
            await player.submit(urgent, start, sequence=2)
            assert player.is_pending("u_2")
            await player.update(state, next_sequence=3, reconnected={"p_2"})
            assert not player.is_pending("u_2")
            assert await player.submit(urgent, start, sequence=2) is None
            await player.submit(translation(3), state, sequence=3)
            await asyncio.wait_for(player.drain(), 1)
            sink.assert_awaited_once()
            assert sink.await_args.args[1].sequence == 3
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("case", ["허용", "기한경과", "권한회수"])
def test_대체_원음은_긴급도와_무관하게_순서대로_보내고_송출_직전_재확인한다(
    case: str,
) -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(state.participants["p_1"], participant_id="p_3")
        first, release = asyncio.Event(), asyncio.Event()
        heard: list[int] = []

        async def send(key: str, request: TtsRequest, pcm: bytes) -> None:
            heard.append(request.sequence)
            if request.sequence == 2:
                first.set()
                await release.wait()

        raw = AsyncMock(side_effect=send)
        allowed = Mock(return_value=True)
        original = replace(original_audio(3, raw), participant_id="p_3", allowed=allowed)
        sink = AsyncMock()
        player = RoomPlayback(
            state, AsyncMock(side_effect=OSError), sink, timeout_ms=1000, max_wait_ms=2000
        )
        try:
            with patch(
                "interpretation.playback.monotonic", return_value=original.play_before - 1
            ) as now:
                await player.submit(
                    replace(translation(2), is_urgent=False),
                    state,
                    sequence=2,
                    original=original_audio(2, raw),
                )
                await player.submit(
                    replace(translation(3), is_urgent=True, participant_id="p_3"),
                    state,
                    sequence=3,
                    original=original,
                )
                assert player.is_pending("u_3")
                player.skip(1, "en")
                await asyncio.wait_for(first.wait(), 1)
                assert heard == [2]
                if case == "기한경과":
                    now.return_value = original.play_before
                if case == "권한회수":
                    allowed.return_value = False
                release.set()
                await asyncio.wait_for(player.drain(), 1)
            assert heard == ([2, 3] if case == "허용" else [2])
            assert not player.is_pending("u_3")
            sink.assert_not_called()
        finally:
            release.set()
            await player.close()

    asyncio.run(run())


def test_취소한_대체_원음은_앞번호를_넘긴_뒤에도_보내지_않는다() -> None:
    async def run() -> None:
        state, raw = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, AsyncMock(), timeout_ms=1000, max_wait_ms=2000)
        try:
            player.skip(2, "en", snapshot=state, original=original_audio(2, raw))
            assert player.is_pending("u_2")
            player.cancel_pending("u_2")
            assert not player.is_pending("u_2")
            player.skip(1, "en")
            await asyncio.wait_for(player.drain(), 1)
            raw.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


def test_합성_정렬을_기다리다_취소하면_다음_번호만_합성한다() -> None:
    async def run() -> None:
        state = room()
        render, sink = AsyncMock(side_effect=synthesize), AsyncMock()

        async def lookup(speaker: str, sample: str, *, timeout_ms: int) -> set[str]:
            # 조회 직후 정렬 대기로 양보하는 시점에 취소한다.
            asyncio.get_running_loop().call_soon(player.cancel_pending, "u_1")
            return {sample}

        state.participants["p_1"].update(voice_clone_on=True, voice_sample_id="sample")
        player = RoomPlayback(
            state, render, sink, timeout_ms=1000, max_wait_ms=2000, ready_ids=lookup
        )
        try:
            assert await player.submit(translation(1), state, sequence=1) is None
            assert not player.is_pending("u_1")
            await player.submit(translation(2), state, sequence=2)
            await asyncio.wait_for(player.drain(), 1)
            render.assert_awaited_once()
            sink.assert_awaited_once()
            assert render.await_args.args[0].sequence == sink.await_args.args[1].sequence == 2
        finally:
            await player.close()

    asyncio.run(run())


def test_같은_발화의_영어는_송출을_마치고_대기하던_일본어만_취소한다() -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(
            state.participants["p_2"], participant_id="p_3", listen_lang="ja"
        )
        started, release = asyncio.Event(), asyncio.Event()
        sent: list[tuple[str, str]] = []

        async def send(key: str, request: TtsRequest, pcm: bytes) -> None:
            started.set()
            await release.wait()
            sent.append((key, request.target_lang))

        player = RoomPlayback(state, synthesize, send, timeout_ms=1000, max_wait_ms=2000)
        try:
            player.skip(1, "en")
            await player.submit(translation(2), state, sequence=2)
            await asyncio.wait_for(started.wait(), 1)
            await player.submit(replace(translation(2), target_lang="ja"), state, sequence=2)
            assert player.is_sending("p_3", "p_1")
            player.cancel_pending("u_2")
            assert player.is_pending("u_2")
            assert not player.is_sending("p_3", "p_1")
            player.skip(1, "ja")
            release.set()
            await asyncio.wait_for(player.drain(), 1)
            assert sent == [("p_2", "en")]
            assert not player.is_pending("u_2")
        finally:
            release.set()
            await player.close()

    asyncio.run(run())
