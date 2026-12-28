"""방 상태와 번역 완료 순서가 엇갈린 경우를 확인한다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, patch

import pytest
from test_playback import room, synthesize, translation

from interpretation.playback import RoomPlayback
from interpretation.stages.tts import TtsRequest, TtsResult


def test_기본_목소리_ID가_없으면_참여자_번호로_기본음을_고른다() -> None:
    async def run() -> None:
        snapshot = room()
        speaker = snapshot.participants["p_1"]
        del speaker["default_voice_id"]
        assert speaker["number"] == 1
        sink = AsyncMock()
        player = RoomPlayback(
            snapshot,
            synthesize,
            sink,
            timeout_ms=1000,
            max_wait_ms=100,
            default_voice_for_number=lambda n: f"default_{n:02d}",
        )
        try:
            result = await player.submit(translation(1), snapshot, sequence=1)
            await player.drain()
            assert result is not None and result.error_code is None
            sink.assert_awaited_once()
            assert sink.await_args.args[1].default_voice_id == "default_01"
        finally:
            await player.close()

    asyncio.run(run())


def test_화자_재접속_이후_이전_세션에서_늦게_도착한_번역은_합성하지_않는다() -> None:
    async def run() -> None:
        previous = room()
        current = replace(room(), version=previous.version + 1)
        render = AsyncMock(side_effect=synthesize)
        sink = AsyncMock()
        player = RoomPlayback(previous, render, sink, timeout_ms=1000, max_wait_ms=100)
        try:
            await player.update(current, next_sequence=2, reconnected={"p_1"})
            await player.submit(translation(1), previous, sequence=1)
            await player.submit(translation(2), current, sequence=2)
            await player.drain()
            assert [call.args[0].sequence for call in render.await_args_list] == [2]
            assert [call.args[1].sequence for call in sink.await_args_list] == [2]
        finally:
            await player.close()

    asyncio.run(run())


def test_기본_목소리_ID와_배정기가_모두_없으면_워커에_실패를_알린다() -> None:
    async def run() -> None:
        snapshot = room()
        del snapshot.participants["p_1"]["default_voice_id"]
        render, sink = AsyncMock(), AsyncMock()
        player = RoomPlayback(snapshot, render, sink, timeout_ms=1000, max_wait_ms=100)
        try:
            result = await player.submit(translation(1), snapshot, sequence=1)
            await player.drain()
            assert result is not None and result.error_code == "TTS_FAILED"
            assert result.sample_rate_hz is None
            render.assert_not_awaited()
            sink.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("stage", ["번역_대기", "합성_중"])
def test_수신_언어_변경은_다음_발화부터_적용하고_다른_언어의_skip은_무시한다(
    stage: str,
) -> None:
    async def run() -> None:
        previous = room()
        current = replace(room(), version=previous.version + 1)
        current.participants["p_2"]["listen_lang"] = "ja"
        sink = AsyncMock()
        started, release = asyncio.Event(), asyncio.Event()

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 1:
                started.set()
                await release.wait()
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(previous, render, sink, timeout_ms=1000, max_wait_ms=1000)
        try:
            first = None
            if stage == "합성_중":
                first = asyncio.create_task(player.submit(translation(1), previous, sequence=1))
                await asyncio.wait_for(started.wait(), 1)
            await player.update(current, next_sequence=2)
            player.skip(1, "ja")
            player.skip(2, "en")
            await player.submit(replace(translation(2), target_lang="ja"), current, sequence=2)
            release.set()
            if first is None:
                await player.submit(translation(1), previous, sequence=1)
            else:
                await first
            await player.drain()
            assert [
                (call.args[0], call.args[1].sequence, call.args[1].target_lang)
                for call in sink.await_args_list
            ] == [("p_2", 1, "en"), ("p_2", 2, "ja")]
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("stage", ["번역_대기", "합성_중", "송출_중"])
def test_통역을_껐다_켜면_직전_발화는_끝까지_보내고_꺼진_구간은_기다리지_않는다(
    stage: str,
) -> None:
    async def run() -> None:
        previous = room()
        off = replace(room(), version=previous.version + 1)
        off.participants["p_2"]["interpretation_on"] = False
        resumed = replace(room(), version=previous.version + 2)
        started, release = asyncio.Event(), asyncio.Event()
        heard = []

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 1 and stage == "합성_중":
                started.set()
                await release.wait()
            return await synthesize(request, play, timeout_ms=timeout_ms)

        async def send(listener: str, request: TtsRequest, pcm: bytes) -> None:
            if request.sequence == 1 and stage == "송출_중":
                started.set()
                await release.wait()
            heard.append((listener, request.sequence))

        player = RoomPlayback(previous, render, send, timeout_ms=3000, max_wait_ms=5000)
        try:
            first = None
            if stage != "번역_대기":
                first = asyncio.create_task(player.submit(translation(1), previous, sequence=1))
                await asyncio.wait_for(started.wait(), 1)
            await player.update(off, next_sequence=2)
            assert await player.submit(translation(2), off, sequence=2) is None
            # 3번은 청자가 없어 워커가 submit과 skip을 모두 생략한 경우다.
            await player.update(resumed, next_sequence=4)
            await player.submit(translation(4), resumed, sequence=4)
            release.set()
            if first is None:
                await player.submit(translation(1), previous, sequence=1)
            else:
                await first
            await asyncio.wait_for(player.drain(), 1)
            assert heard == [("p_2", 1), ("p_2", 4)]
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("flag", [None, "is_urgent", "is_cancel"])
def test_5초_통역_네_개가_겹치면_밀린_일반_음성만_건너뛴다(flag: str | None) -> None:
    async def run() -> None:
        state = room()
        release = asyncio.Event()
        started = asyncio.Event()
        heard = []
        expired = []

        async def send(key: str, request: TtsRequest, pcm: bytes) -> None:
            heard.append(request.sequence)
            started.set()
            await release.wait()
            clock.return_value += 5

        player = RoomPlayback(
            state,
            synthesize,
            send,
            timeout_ms=1000,
            max_wait_ms=100,
            on_expired=lambda req: expired.append(req.sequence),
        )
        with patch("interpretation.playback.monotonic", return_value=0.0) as clock:
            try:
                await player.submit(translation(1), state, sequence=1)
                await asyncio.wait_for(started.wait(), 1)
                for number in (2, 3, 4):
                    item = translation(number)
                    if flag and number == 4:
                        item = replace(item, **{flag: True})
                    await player.submit(item, state, sequence=number)
                release.set()
                await player.drain()
                assert heard == ([1, 4] if flag else [1])
                assert expired == ([2, 3] if flag else [2, 3, 4])
                assert await player.submit(translation(2), state, sequence=2) is None
                await player.submit(translation(5), state, sequence=5)
                await player.drain()
                assert heard[-1] == 5
            finally:
                await player.close()

    asyncio.run(run())


def test_청자별로_3초가_된_통역만_생략하고_그_뒤의_새_통역은_유지한다() -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(state.participants["p_2"], participant_id="p_3")
        heard = {"p_2": [], "p_3": []}
        release, second = asyncio.Event(), asyncio.Event()

        async def send(key: str, request: TtsRequest, pcm: bytes) -> None:
            heard[key].append(request.sequence)
            if key == "p_2" and request.sequence == 1:
                await release.wait()
            if request.sequence == 2:
                second.set()

        player = RoomPlayback(state, synthesize, send, timeout_ms=1000, max_wait_ms=100)
        with patch("interpretation.playback.monotonic", return_value=0.0) as clock:
            try:
                for number in (1, 2):
                    await player.submit(translation(number), state, sequence=number)
                await asyncio.wait_for(second.wait(), 1)
                clock.return_value = 0.001
                await player.submit(translation(3), state, sequence=3)
                clock.return_value = 3.0
                release.set()
                await player.drain()
                assert heard == {"p_2": [1, 3], "p_3": [1, 2, 3]}
            finally:
                await player.close()

    asyncio.run(run())


def test_앞_순번이_비어도_긴급_지시를_먼저_한번만_재생한다() -> None:
    async def run() -> None:
        state, sink = room(), AsyncMock()
        player = RoomPlayback(state, synthesize, sink, timeout_ms=1000, max_wait_ms=5000)
        try:
            await player.submit(replace(translation(2), is_urgent=True), state, sequence=2)
            await asyncio.wait_for(player.drain(), 1)
            assert sink.await_args.args[1].sequence == 2
            assert await player.submit(translation(2), state, sequence=2) is None
            for number in (1, 3):
                await player.submit(translation(number), state, sequence=number)
            await asyncio.wait_for(player.drain(), 1)
            assert [c.args[1].sequence for c in sink.await_args_list] == [2, 1, 3]
        finally:
            await player.close()

    asyncio.run(run())


def test_밀린_통역의_음높이를_유지하며_속도를_높여_다음_발화를_살린다() -> None:
    async def run() -> None:
        state, release = room(), asyncio.Event()
        heard = []
        # 1.55초짜리 400Hz 시험 신호다. 두 번 그대로 들으면 세 번째가 3초를 넘는다.
        pcm = (b"\x00\x10" * 30 + b"\x00\xf0" * 30) * 620

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            play(pcm)
            return await synthesize(request, lambda _: None, timeout_ms=timeout_ms)

        async def send(key: str, request: TtsRequest, audio: bytes) -> None:
            await release.wait()
            heard.append(audio)
            clock.return_value += len(audio) / 48000

        player = RoomPlayback(state, render, send, timeout_ms=1000, max_wait_ms=100)
        with patch("interpretation.playback.monotonic", return_value=0.0) as clock:
            try:
                for number in (1, 2, 3):
                    await player.submit(translation(number), state, sequence=number)
                release.set()
                await player.drain()
                first, faster, last = heard
                assert first == last == pcm
                duration = len(faster) / 48000
                assert duration == pytest.approx(1.55 / 1.15, abs=0.01)
                samples = memoryview(faster).cast("h")
                periods = sum(a < 0 <= b for a, b in zip(samples, samples[1:], strict=False))
                assert periods / duration == pytest.approx(400, abs=2)
            finally:
                await player.close()

    asyncio.run(run())
