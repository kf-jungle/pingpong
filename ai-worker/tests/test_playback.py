"""방 재생기의 합성, 순서, 청자별 수명 주기를 검증한다."""

import asyncio
from collections.abc import Callable
from copy import deepcopy
from dataclasses import replace
from unittest.mock import AsyncMock, Mock, call

import pytest

from interpretation.playback import RoomPlayback
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult
from scripts.check_playback import example

_SNAPSHOT, _TRANSLATION = asyncio.run(example())
PCM = b"\x01\x00\x02\x00"


def room() -> RoomSnapshot:
    return deepcopy(_SNAPSHOT)


def translation(number: int) -> TranslationResult:
    return replace(_TRANSLATION, utterance_id=f"u_{number}")


async def synthesize(
    request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
) -> TtsResult:
    play(PCM[:2])
    play(PCM[2:])
    return TtsResult(
        request.utterance_id,
        request.participant_id,
        request.target_lang,
        24000,
        request.is_urgent,
        request.is_cancel,
        1,
        None,
    )


def test_첫_두_합성이_역순으로_끝나도_한번씩_순서대로_보낸다() -> None:
    async def run() -> None:
        snapshot = room()
        render, sink, done = AsyncMock(side_effect=synthesize), AsyncMock(), Mock()
        player = RoomPlayback(
            snapshot, render, sink, timeout_ms=100, max_wait_ms=1000, on_synthesized=done
        )
        await player.submit(translation(2), snapshot, sequence=2)
        assert await player.submit(translation(2), snapshot, sequence=2) is None
        sink.assert_not_called()
        await player.submit(translation(1), snapshot, sequence=1)
        await player.drain()
        assert await player.submit(translation(1), snapshot, sequence=1) is None
        assert [item.args[0].sequence for item in done.call_args_list] == [2, 1]
        assert render.await_count == 2
        assert sink.await_args_list == [
            call("p_2", item.args[0], PCM) for item in reversed(done.call_args_list)
        ]
        await player.close()

    asyncio.run(run())


def test_합성은_언어별_한번이고_느린_청자가_다른_청자를_막지_않는다() -> None:
    async def run() -> None:
        snapshot = room()
        speaker, listener = snapshot.participants.values()
        speaker["listen_lang"] = "en"
        snapshot.participants["p_3"] = dict(listener, participant_id="p_3")
        snapshot.participants["p_4"] = dict(listener, participant_id="p_4", interpretation_on=False)
        finished = asyncio.Event()
        blocked = asyncio.Event()
        heard: list[str] = []

        async def sink(key: str, request: TtsRequest, pcm: bytes) -> None:
            if key == "p_2":
                await blocked.wait()
            heard.append(key)
            finished.set()

        render = AsyncMock(side_effect=synthesize)
        player = RoomPlayback(snapshot, render, sink, timeout_ms=100, max_wait_ms=100)
        await player.submit(translation(1), snapshot, sequence=1)
        await asyncio.wait_for(finished.wait(), 1)
        assert heard == ["p_3"]
        render.assert_awaited_once()
        blocked.set()
        await player.drain()
        assert heard == ["p_3", "p_2"]
        await player.close()

    asyncio.run(run())


def test_같은_언어와_동의_철회_및_번역_실패에는_합성하지_않는다() -> None:
    async def run() -> None:
        snapshot = room()
        render, sink = AsyncMock(), AsyncMock()
        player = RoomPlayback(snapshot, render, sink, timeout_ms=100, max_wait_ms=100)
        await player.submit(
            replace(translation(1), error_code="TRANSLATION_FAILED"), snapshot, sequence=1
        )
        snapshot.participants["p_1"]["speak_lang"] = "en"
        await player.submit(translation(2), snapshot, sequence=2)
        snapshot.participants["p_1"].update(speak_lang="ko", ai_processing_consent=False)
        await player.submit(translation(3), snapshot, sequence=3)
        await player.drain()
        render.assert_not_called()
        sink.assert_not_called()
        await player.close()

    asyncio.run(run())


def test_동의하고_준비된_샘플만_넘기고_철회되면_대기중_복제음을_기본음으로_바꾼다() -> None:
    async def run() -> None:
        snapshot = room()
        snapshot.participants["p_1"].update(voice_clone_on=True, voice_sample_id="vs_123")
        render, sink = AsyncMock(side_effect=synthesize), AsyncMock()
        player = RoomPlayback(snapshot, render, sink, timeout_ms=100, max_wait_ms=1000)
        await player.submit(translation(2), snapshot, sequence=2, ready_voice_sample_ids={"vs_123"})
        assert render.await_args.args[0].voice_sample_id == "vs_123"
        await player.submit(translation(3), snapshot, sequence=3)
        assert render.await_args.args[0].voice_sample_id is None
        await player.update(room(), next_sequence=4)
        player.skip(1, "en")
        await player.drain()
        assert render.await_count == 3
        assert render.await_args.args[0].sequence == 2
        assert render.await_args.args[0].voice_sample_id is None
        requests = [call.args[1] for call in sink.await_args_list]
        assert [request.sequence for request in requests] == [2, 3]
        assert all(request.voice_sample_id is None for request in requests)
        assert all(request.default_voice_id == "default_01" for request in requests)
        await player.close()

    asyncio.run(run())


def test_누락_번호가_있어도_대기_상한_뒤_진행하고_늦은_발화는_버린다() -> None:
    async def run() -> None:
        snapshot = room()
        sink = AsyncMock()
        player = RoomPlayback(snapshot, synthesize, sink, timeout_ms=100, max_wait_ms=5)
        for number in range(2, 5000, 2):
            player.skip(number, "en")
        await player.submit(translation(5001), snapshot, sequence=5001)
        await asyncio.wait_for(player.drain(), 1)
        assert await player.submit(translation(1), snapshot, sequence=1) is None
        sink.assert_awaited_once()
        assert sink.await_args.args[1].sequence == 5001
        await player.close()

    asyncio.run(run())


@pytest.mark.parametrize(
    "failure", ["조각후실패", "제한시간", "잘못된결과", "잘못된음성", "다른화자"]
)
def test_잘못된_합성을_송출하지_않고_워커에_오류를_알린다(failure: str) -> None:
    async def run() -> None:
        snapshot = room()
        sink = AsyncMock()

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult | None:
            if failure == "제한시간":
                await asyncio.Event().wait()
            if failure == "잘못된결과":
                return None
            if failure == "잘못된음성":
                play(b"x")
            result = await synthesize(request, play, timeout_ms=timeout_ms)
            if failure == "조각후실패":
                raise OSError
            if failure == "다른화자":
                return replace(result, participant_id="p_9")
            return result

        player = RoomPlayback(snapshot, render, sink, timeout_ms=20, max_wait_ms=100)
        result = await player.submit(translation(1), snapshot, sequence=1)
        assert result and result.error_code == (
            "TTS_TIMEOUT" if failure == "제한시간" else "TTS_FAILED"
        )
        assert result.sample_rate_hz is None
        await player.drain()
        sink.assert_not_called()
        await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("action", ["재접속", "퇴장", "취소", "방종료"])
def test_합성_중_세션이_끝나면_늦은_결과도_나오지_않는다(action: str) -> None:
    async def run() -> None:
        snapshot = room()
        started, sink = asyncio.Event(), AsyncMock()

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 1:
                started.set()
                try:
                    await asyncio.Event().wait()
                except asyncio.CancelledError:
                    # 취소를 받았지만 정상 음성을 반환하는 외부 합성기를 재현한다.
                    return await synthesize(request, play, timeout_ms=timeout_ms)
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(snapshot, render, sink, timeout_ms=1000, max_wait_ms=100)
        task = asyncio.create_task(player.submit(translation(1), snapshot, sequence=1))
        await started.wait()
        if action == "방종료":
            await player.close()
        elif action == "취소":
            player.cancel("u_1")
        elif action == "퇴장":
            current = room()
            del current.participants["p_2"]
            await player.update(current, next_sequence=2)
        else:
            await player.update(snapshot, next_sequence=2, reconnected={"p_2"})
        assert await task is None
        if action in {"재접속", "취소"}:
            await player.submit(translation(2), snapshot, sequence=2)
        await player.drain()
        assert [item.args[1].sequence for item in sink.await_args_list] == (
            [2] if action in {"재접속", "취소"} else []
        )
        await player.close()

    asyncio.run(run())


def test_송출_실패가_사라지지_않고_다음_발화는_계속_처리한다() -> None:
    async def run() -> None:
        snapshot = room()
        sink = AsyncMock(side_effect=[RuntimeError, None])
        player = RoomPlayback(snapshot, synthesize, sink, timeout_ms=100, max_wait_ms=100)
        await player.submit(translation(1), snapshot, sequence=1)
        await player.submit(translation(2), snapshot, sequence=2)
        with pytest.raises(RuntimeError, match="청자 트랙"):
            await player.drain()
        assert [item.args[1].sequence for item in sink.await_args_list] == [1, 2]
        await player.drain()
        await player.close()

    asyncio.run(run())


def test_재생_중_취소하면_그_발화만_끊고_다음_발화를_보낸다() -> None:
    async def run() -> None:
        snapshot = room()
        started, interrupted = asyncio.Event(), asyncio.Event()
        heard = []

        async def play(key: str, request: TtsRequest, pcm: bytes) -> None:
            if request.sequence == 1:
                started.set()
                try:
                    await asyncio.Event().wait()
                finally:
                    interrupted.set()
            heard.append(request.sequence)

        player = RoomPlayback(snapshot, synthesize, play, timeout_ms=100, max_wait_ms=100)
        await player.submit(translation(1), snapshot, sequence=1)
        await started.wait()
        await player.submit(translation(2), snapshot, sequence=2)
        player.cancel("u_1")
        await asyncio.wait_for(player.drain(), 1)
        assert interrupted.is_set() and heard == [2]
        await player.close()

    asyncio.run(run())
