"""합성이 끝나기 전에 재생을 시작한 경우를 확인한다."""

import asyncio
import logging
from collections import defaultdict
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, Mock

import pytest
from livekit import rtc
from test_playback import room, translation
from test_voice_playback import original_audio

from interpretation.playback import RoomPlayback
from interpretation.playout import LiveKitOutput, SpeechAudio
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.tts import TtsRequest, TtsResult

FRAME = b"\x10\x01" * 480  # 20ms


class Voice:
    """시험이 조각을 하나씩 내보내는 합성기. None은 문장의 끝, 예외는 도중 실패다."""

    def __init__(self) -> None:
        self.chunks: defaultdict[tuple[int, str | None], asyncio.Queue] = defaultdict(asyncio.Queue)
        self.requests: list[TtsRequest] = []

    def send(
        self, sequence: int, *chunks: bytes | Exception | None, sample: str | None = None
    ) -> None:
        for chunk in chunks:
            self.chunks[sequence, sample].put_nowait(chunk)

    async def __call__(
        self, request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
    ) -> TtsResult:
        self.requests.append(request)
        queue = self.chunks[request.sequence, request.voice_sample_id]
        while (chunk := await queue.get()) is not None:
            if isinstance(chunk, Exception):
                raise chunk
            play(chunk)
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


class Ears:
    """청자마다 무엇을 들었는지 모은다. 실제 송출기처럼 문장이 끝날 때까지 돌아오지 않는다."""

    def __init__(self) -> None:
        self.heard: defaultdict[str, dict[int, SpeechAudio | bytes]] = defaultdict(dict)
        self.stopped: list[tuple[str, int]] = []
        self.hold = asyncio.Event()
        self.hold.set()

    async def __call__(self, key: str, request: TtsRequest, pcm: bytes | SpeechAudio) -> None:
        assert request.sequence not in self.heard[key], "같은 문장을 두 번 들려줬다"
        self.heard[key][request.sequence] = pcm
        try:
            if isinstance(pcm, SpeechAudio):
                changed = asyncio.Event()
                pcm.readers.add(changed)
                while not pcm.ended:
                    changed.clear()
                    await changed.wait()
            await self.hold.wait()
        except asyncio.CancelledError:
            self.stopped.append((key, request.sequence))
            raise

    def pcm(self, key: str) -> dict[int, bytes]:
        return {n: bytes(getattr(p, "pcm", p)) for n, p in self.heard[key].items()}


async def settle() -> None:
    for _ in range(12):
        await asyncio.sleep(0)


@asynccontextmanager
async def playing(
    state: RoomSnapshot, *, timeout_ms: int = 1000, start_buffer_ms: int = 40, **options: object
) -> AsyncIterator[tuple[RoomPlayback, Voice, Ears]]:
    voice, ears = Voice(), Ears()
    player = RoomPlayback(
        state,
        voice,
        ears,
        timeout_ms=timeout_ms,
        max_wait_ms=1000,
        start_buffer_ms=start_buffer_ms,
        **options,
    )
    try:
        async with asyncio.timeout(5):
            yield player, voice, ears
    finally:
        await player.close()


def cloned(state: RoomSnapshot) -> RoomSnapshot:
    state.participants["p_1"].update(voice_clone_on=True, voice_sample_id="sample")
    return state


def test_버퍼만큼_모이면_합성이_끝나기_전에_재생하고_모든_조각을_한번씩_들려준다() -> None:
    async def run() -> None:
        ready, done = Mock(), Mock()
        async with playing(room(), on_ready=ready, on_synthesized=done) as (player, voice, ears):
            task = asyncio.create_task(player.submit(translation(1), room(), sequence=1))
            voice.send(1, FRAME)
            await settle()
            assert not ears.heard["p_2"] and not ready.called
            voice.send(1, FRAME)
            await settle()
            assert ears.pcm("p_2") == {1: FRAME * 2}
            ready.assert_called_once()
            assert not task.done() and not done.called
            voice.send(1, FRAME, None)
            result = await task
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME * 3}
            assert result and not result.error_code
            assert result.duration_ms == ready.call_args.args[1]
            done.assert_called_once()

    asyncio.run(run())


def test_첫_소리가_제한_안에_나오면_합성이_제한보다_길어도_끝까지_들려준다() -> None:
    async def run() -> None:
        async with playing(room(), timeout_ms=300) as (player, voice, ears):
            task = asyncio.create_task(player.submit(translation(1), room(), sequence=1))
            for _ in range(5):
                voice.send(1, FRAME * 2)
                await asyncio.sleep(0.1)
            voice.send(1, None)
            result = await task
            assert result and not result.error_code
            assert ears.pcm("p_2") == {1: FRAME * 10}

    asyncio.run(run())


@pytest.mark.parametrize("total", ["제한_안", "제한_초과"])
def test_버퍼를_문장보다_길게_잡으면_모두_만든_뒤에만_재생한다(total: str) -> None:
    async def run() -> None:
        original = AsyncMock()
        async with playing(room(), timeout_ms=150, start_buffer_ms=60000) as (player, voice, ears):
            task = asyncio.create_task(
                player.submit(
                    translation(1), room(), sequence=1, original=original_audio(1, original)
                )
            )
            voice.send(1, FRAME * 100)
            await settle()
            assert not ears.heard["p_2"]
            if total == "제한_안":
                voice.send(1, FRAME, None)
            result = await task
            await player.drain()
            if total == "제한_안":
                assert ears.heard["p_2"] == {1: FRAME * 101}  # 속도를 바꿀 수 있는 완성된 음성
                original.assert_not_awaited()
            else:
                assert result and result.error_code == "TTS_TIMEOUT"
                assert not ears.heard["p_2"]
                original.assert_awaited_once()

    asyncio.run(run())


@pytest.mark.parametrize("failure", ["오류", "멈춤"])
def test_재생_도중_실패하면_거기서_멈추고_원음_없이_다음_말로_넘어간다(failure: str) -> None:
    async def run() -> None:
        original, done = AsyncMock(), Mock()
        async with playing(room(), timeout_ms=100, on_synthesized=done) as (player, voice, ears):
            first = asyncio.create_task(
                player.submit(
                    translation(1), room(), sequence=1, original=original_audio(1, original)
                )
            )
            voice.send(1, FRAME * 2)
            await settle()
            if failure == "오류":
                voice.send(1, OSError())
            result = await first
            assert result and result.error_code == "TTS_FAILED" and result.sample_rate_hz is None
            voice.send(2, FRAME, None)
            await player.submit(translation(2), room(), sequence=2)
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME * 2, 2: FRAME}
            assert [c.args[1].error_code for c in done.call_args_list] == ["TTS_FAILED", None]
            original.assert_not_awaited()

    asyncio.run(run())


@pytest.mark.parametrize("has_original", [True, False])
def test_실패했을_때_아직_차례를_기다리던_청자만_원음을_듣는다(has_original: bool) -> None:
    async def run() -> None:
        state = room()
        state.participants["p_3"] = dict(state.participants["p_1"], participant_id="p_3")
        original = AsyncMock()
        async with playing(state) as (player, voice, ears):
            ears.hold.clear()
            # 같은 화자의 앞말을 아직 듣고 있는 p_2는 두 번째 말을 시작하지 못한다.
            voice.send(1, FRAME, None)
            await player.submit(translation(1), state, sequence=1)
            state.participants["p_4"] = dict(state.participants["p_2"], participant_id="p_4")
            await player.update(state, next_sequence=2)
            second = asyncio.create_task(
                player.submit(
                    translation(2),
                    state,
                    sequence=2,
                    original=original_audio(2, original) if has_original else None,
                )
            )
            voice.send(2, FRAME * 2)
            await settle()
            assert 2 in ears.heard["p_4"] and 2 not in ears.heard["p_2"]
            voice.send(2, OSError())
            await second
            ears.hold.set()
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME}
            assert [c.args[0] for c in original.await_args_list] == ["p_2"] * has_original

    asyncio.run(run())


def test_같은_화자의_다음_말은_만드는_중인_앞말이_끝날_때까지_기다린다() -> None:
    async def run() -> None:
        async with playing(room()) as (player, voice, ears):
            first = asyncio.create_task(player.submit(translation(1), room(), sequence=1))
            voice.send(1, FRAME * 2)
            voice.send(2, FRAME, None)
            await player.submit(translation(2), room(), sequence=2)
            await settle()
            assert list(ears.heard["p_2"]) == [1]
            voice.send(1, FRAME, None)
            await first
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME * 3, 2: FRAME}

    asyncio.run(run())


def test_만드는_도중_복제를_끄면_듣던_청자는_멈추고_기다리던_청자는_기본음으로_듣는다() -> None:
    async def run() -> None:
        state, off, done = cloned(room()), room(), Mock()
        for snapshot in (state, off):
            snapshot.participants["p_4"] = dict(
                snapshot.participants["p_2"], participant_id="p_4", interpretation_on=False
            )
        async with playing(state, on_synthesized=done) as (player, voice, ears):
            ears.hold.clear()
            voice.send(1, FRAME, None)
            await player.submit(translation(1), state, sequence=1)
            for snapshot in (state, off):
                snapshot.participants["p_4"]["interpretation_on"] = True
            await player.update(state, next_sequence=2)
            second = asyncio.create_task(
                player.submit(translation(2), state, sequence=2, ready_voice_sample_ids={"sample"})
            )
            voice.send(2, FRAME * 2, sample="sample")
            await settle()
            assert 2 in ears.heard["p_4"] and 2 not in ears.heard["p_2"]
            await player.update(off, next_sequence=3)
            assert await second is None
            assert ears.stopped == [("p_4", 2)]
            voice.send(2, FRAME * 5, None)
            ears.hold.set()
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME, 2: FRAME * 5}
            assert ears.pcm("p_4") == {2: FRAME * 2}
            assert [r.voice_sample_id for r in voice.requests] == [None, "sample", None]
            # 만들던 복제음은 성공을 알린 적이 없으므로 바꾼 기본음의 결과를 알린다.
            assert [c.args[0].sequence for c in done.call_args_list] == [1, 2]

    asyncio.run(run())


def test_복제음을_다_만든_순간에_복제를_꺼도_합성_성공은_한번_알린다() -> None:
    async def run() -> None:
        updates, done = [], Mock()

        def revoke(request: TtsRequest, _: int) -> None:
            # 합성은 끝났지만 submit이 아직 깨어나지 않은 틈에 방 상태가 바뀐다.
            if request.voice_sample_id:
                updates.append(asyncio.create_task(player.update(room(), next_sequence=2)))

        state = cloned(room())
        async with playing(state, start_buffer_ms=60000, on_ready=revoke, on_synthesized=done) as (
            player,
            voice,
            ears,
        ):
            voice.send(1, FRAME * 2, None, sample="sample")
            voice.send(1, FRAME * 3, None)
            result = await player.submit(
                translation(1), state, sequence=1, ready_voice_sample_ids={"sample"}
            )
            await asyncio.gather(*updates)
            await player.drain()
            assert updates and ears.pcm("p_2") == {1: FRAME * 3}
            assert result and not result.error_code
            done.assert_called_once()

    asyncio.run(run())


def test_만들던_복제음을_바꾼_기본음도_취소하면_들려주지_않는다() -> None:
    async def run() -> None:
        state = cloned(room())
        async with playing(state) as (player, voice, ears):
            ears.hold.clear()
            voice.send(1, FRAME, None)
            await player.submit(translation(1), state, sequence=1)
            second = asyncio.create_task(
                player.submit(translation(2), state, sequence=2, ready_voice_sample_ids={"sample"})
            )
            voice.send(2, FRAME * 2, sample="sample")
            await settle()
            await player.update(room(), next_sequence=3)
            assert await second is None
            player.cancel("u_2")
            voice.send(2, FRAME * 5, None)
            ears.hold.set()
            await player.drain()
            assert ears.pcm("p_2") == {1: FRAME}

    asyncio.run(run())


@pytest.mark.parametrize("action", ["화자재접속", "화자퇴장", "취소", "동의철회", "방종료"])
def test_만드는_도중_말을_거두면_재생과_합성을_함께_멈춘다(action: str) -> None:
    async def run() -> None:
        state, original = room(), AsyncMock()
        async with playing(state) as (player, voice, ears):
            task = asyncio.create_task(
                player.submit(
                    translation(1), state, sequence=1, original=original_audio(1, original)
                )
            )
            voice.send(1, FRAME * 2)
            await settle()
            audio = ears.heard["p_2"][1]
            current = room()
            if action == "화자재접속":
                await player.update(current, next_sequence=2, reconnected={"p_1"})
            elif action == "화자퇴장":
                del current.participants["p_1"]
                await player.update(current, next_sequence=2)
            elif action == "동의철회":
                current.participants["p_1"]["ai_processing_consent"] = False
                await player.update(current, next_sequence=2)
            elif action == "취소":
                player.cancel("u_1")
            else:
                await player.close()
            assert await task is None
            voice.send(1, FRAME * 3, None)
            await settle()
            assert ears.stopped == [("p_2", 1)]
            assert bytes(audio.pcm) == FRAME * 2
            original.assert_not_awaited()

    asyncio.run(run())


def _source() -> Mock:
    return Mock(spec=rtc.AudioSource, sample_rate=24000, num_channels=1, queued_duration=0.0)


def _frames(source: Mock) -> list[bytes]:
    return [bytes(item.args[0].data) for item in source.capture_frame.await_args_list]


def test_조각이_늦으면_낱말_중간을_채우지_않고_이어서_보내며_끊긴_횟수를_남긴다(
    caplog: pytest.LogCaptureFixture,
) -> None:
    async def run() -> None:
        source, audio = _source(), SpeechAudio()
        request = _request(1, "p_1")
        audio.append(FRAME + FRAME[:100])
        task = asyncio.create_task(LiveKitOutput({"p_2": source})("p_2", request, audio))
        await settle()
        assert _frames(source) == [FRAME]
        await asyncio.sleep(0.05)
        audio.append(FRAME[100:])
        await settle()
        assert _frames(source) == [FRAME, FRAME]
        source.wait_for_playout.assert_not_awaited()
        audio.append(FRAME[:10])
        audio.end(complete=True)
        await asyncio.wait_for(task, 1)
        assert _frames(source) == [FRAME, FRAME, FRAME[:10].ljust(960, b"\0")]
        source.wait_for_playout.assert_awaited_once()
        source.clear_queue.assert_not_called()

    with caplog.at_level(logging.INFO, "interpretation.playout"):
        asyncio.run(run())
    assert [r.args[1] for r in caplog.records] == [1]


def test_한_화자의_조각이_늦어도_다른_화자는_계속_들린다() -> None:
    async def run() -> None:
        source, audio = _source(), SpeechAudio()
        output = LiveKitOutput({"p_2": source})
        audio.append(FRAME)
        slow = asyncio.create_task(output("p_2", _request(1, "p_1"), audio))
        await settle()
        other = b"\x00\x04" * 480
        await asyncio.wait_for(output("p_2", _request(2, "p_3"), other * 3), 1)
        assert _frames(source) == [FRAME, other, other, other]
        audio.end(complete=False)  # 도중에 실패하면 받은 데까지만 들려준다.
        await asyncio.wait_for(slow, 1)
        assert len(_frames(source)) == 4

    asyncio.run(run())


def _request(sequence: int, participant_id: str) -> TtsRequest:
    return TtsRequest(
        f"u_{sequence}", participant_id, sequence, "en", "hi", False, False, None, "default_01"
    )


def test_완성된_음성은_만드는_중인_음성과_달리_bytes로_넘겨_속도를_바꿀_수_있다() -> None:
    async def run() -> None:
        async with playing(room()) as (player, voice, ears):
            voice.send(1, FRAME * 5, None)
            await player.submit(translation(1), room(), sequence=1)
            await player.drain()
            assert ears.heard["p_2"] == {1: FRAME * 5}
            slow = asyncio.create_task(player.submit(translation(2), room(), sequence=2))
            voice.send(2, FRAME * 5)
            await settle()
            assert isinstance(ears.heard["p_2"][2], SpeechAudio)
            voice.send(2, None)
            await slow

    asyncio.run(run())
