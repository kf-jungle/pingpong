"""목소리 준비 조회와 합성 단계가 같은 발화와 시간 예산을 유지하는지 확인한다."""

import asyncio
from collections.abc import Callable
from dataclasses import replace
from time import monotonic
from unittest.mock import AsyncMock, Mock, patch

import pytest
from test_playback import PCM, room, synthesize, translation

from interpretation.playback import OriginalAudio, RoomPlayback, Synthesizer
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.voice_playback import FetchWav, create_voice_playback


def clone_room() -> RoomSnapshot:
    snapshot = room()
    speaker = snapshot.participants["p_1"]
    del speaker["default_voice_id"]
    speaker.update(voice_clone_on=True, voice_sample_id="sample")
    return snapshot


async def default_voice(
    request: TtsRequest, play: Callable[[bytes], None], *, fetch_wav: FetchWav, timeout_ms: int
) -> TtsResult:
    assert request.voice_sample_id is None
    assert request.default_voice_id == "speaker"
    await fetch_wav(request.text, request.default_voice_id, request.target_lang)
    return await synthesize(request, play, timeout_ms=timeout_ms)


async def authorized(
    request: TtsRequest, play: Callable[[bytes], None], *, default: Synthesizer, timeout_ms: int
) -> TtsResult:
    if request.voice_sample_id is not None:
        return await synthesize(request, play, timeout_ms=timeout_ms)
    return await default(request, play, timeout_ms=timeout_ms)


@pytest.mark.parametrize("status", ["준비", "거절", "시간초과", "꺼짐", "조회오류"])
def test_준비_조회부터_합성까지_하나의_제한시간과_권한_경로를_쓴다(status: str) -> None:
    async def run() -> None:
        snapshot = clone_room()
        if status == "꺼짐":
            snapshot.participants["p_1"]["voice_clone_on"] = False

        async def lookup(participant_id: str, sample_id: str, *, timeout_ms: int) -> set[str]:
            if status == "시간초과":
                await asyncio.Event().wait()
            if status == "조회오류":
                raise OSError
            return {sample_id} if status == "준비" else set()

        clones = Mock(
            ready_ids=AsyncMock(side_effect=lookup), synthesize=AsyncMock(side_effect=authorized)
        )
        sink, fetch, done = AsyncMock(), AsyncMock(), Mock()
        player = create_voice_playback(
            snapshot,
            sink,
            clones=clones,
            synthesize_default=default_voice,
            fetch_wav=fetch,
            default_voice_id_for_number=lambda _: "speaker",
            timeout_ms=400,
            max_wait_ms=100,
            on_synthesized=done,
        )
        try:
            translated = translation(1)
            result = await player.submit(
                translated, snapshot, sequence=1, ready_voice_sample_ids={"sample"}
            )
            await player.drain()
            assert result and not result.error_code
            if status == "꺼짐":
                clones.ready_ids.assert_not_awaited()
            else:
                clones.ready_ids.assert_awaited_once_with("p_1", "sample", timeout_ms=100)
            clones.synthesize.assert_awaited_once()
            request = clones.synthesize.await_args.args[0]
            done.assert_called_once_with(request, result)
            sink.assert_awaited_once_with("p_2", request, PCM)
            if status == "준비":
                assert request.voice_sample_id == "sample"
                fetch.assert_not_called()
            else:
                assert request.voice_sample_id is None
                fetch.assert_awaited_once_with(translated.text, "speaker", "en")
            if status == "시간초과":
                assert 0 < clones.synthesize.await_args.kwargs["timeout_ms"] <= 301
                assert result.duration_ms >= 100
        finally:
            await player.close()

    asyncio.run(run())


def test_권한_확인_실패시_재생기가_기본음을_직접_재시도하지_않는다() -> None:
    async def run() -> None:
        snapshot = room()
        denied = TtsResult("u_1", "p_1", "en", None, False, False, 1, "TTS_FAILED")
        clones = Mock(ready_ids=AsyncMock(), synthesize=AsyncMock(return_value=denied))
        sink, fetch = AsyncMock(), AsyncMock()
        player = create_voice_playback(
            snapshot,
            sink,
            clones=clones,
            synthesize_default=default_voice,
            fetch_wav=fetch,
            default_voice_id_for_number=lambda _: "speaker",
            timeout_ms=400,
            max_wait_ms=100,
        )
        try:
            result = await player.submit(translation(1), snapshot, sequence=1)
            await player.drain()
            assert result and result.error_code == "TTS_FAILED"
            clones.synthesize.assert_awaited_once()
            fetch.assert_not_awaited()
            sink.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize("action", ["취소", "화자재접속", "청자재접속", "복제철회", "동의철회"])
def test_조회중_중복을_무시하고_복제만_철회하면_기본음으로_바꾼다(action: str) -> None:
    async def run() -> None:
        snapshot = clone_room()
        started = asyncio.Event()

        async def lookup(participant_id: str, sample_id: str, *, timeout_ms: int) -> set[str]:
            started.set()
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                # 외부 조회가 취소된 뒤 성공을 반환해도 합성을 차단해야 한다.
                return {sample_id}
            return set()

        clones = Mock(
            ready_ids=AsyncMock(side_effect=lookup), synthesize=AsyncMock(side_effect=authorized)
        )
        sink = AsyncMock()
        player = create_voice_playback(
            snapshot,
            sink,
            clones=clones,
            synthesize_default=default_voice,
            fetch_wav=AsyncMock(),
            default_voice_id_for_number=lambda _: "speaker",
            timeout_ms=1000,
            max_wait_ms=100,
        )
        try:
            task = asyncio.create_task(player.submit(translation(1), snapshot, sequence=1))
            await asyncio.wait_for(started.wait(), 1)
            assert await player.submit(translation(1), snapshot, sequence=1) is None
            if action == "취소":
                player.cancel("u_1")
            else:
                current = replace(clone_room(), version=snapshot.version + 1)
                reconnected = set()
                if action == "복제철회":
                    current.participants["p_1"]["voice_clone_on"] = False
                elif action == "동의철회":
                    current.participants["p_1"]["ai_processing_consent"] = False
                else:
                    reconnected.add("p_1" if action == "화자재접속" else "p_2")
                await player.update(current, next_sequence=2, reconnected=reconnected)
            result = await task
            await player.drain()
            clones.ready_ids.assert_awaited_once()
            if action == "복제철회":
                assert result and result.error_code is None
                clones.synthesize.assert_awaited_once()
                assert clones.synthesize.await_args.args[0].voice_sample_id is None
                sink.assert_awaited_once()
            else:
                assert result is None
                clones.synthesize.assert_not_awaited()
                sink.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


def original_audio(number: int, sink: AsyncMock) -> OriginalAudio:
    return OriginalAudio(
        utterance_id=f"u_{number}",
        participant_id="p_1",
        pcm=b"\x03\x00",
        play_before=monotonic() + 10,
        allowed=lambda _: True,
        already_heard=lambda _: False,
        sink=sink,
    )


@pytest.mark.parametrize("error", ["TTS_FAILED", "TTS_TIMEOUT"])
def test_원음은_허용된_청자에게만_실패한_번호로_한번_보낸다(error: str) -> None:
    async def run() -> None:
        snapshot = room()
        for key in ("p_3", "p_4"):
            snapshot.participants[key] = dict(snapshot.participants["p_2"], participant_id=key)
        order = []
        original_sink = AsyncMock(
            side_effect=lambda *args: order.append(("원음", args[1].sequence))
        )
        sink = AsyncMock(side_effect=lambda *args: order.append(("합성", args[1].sequence)))
        done = Mock()
        original = replace(
            original_audio(2, original_sink),
            allowed=lambda key: key != "p_3",
            already_heard=lambda key: key == "p_4",
        )

        async def render(
            request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
        ) -> TtsResult:
            if request.sequence == 2:
                return TtsResult("u_2", "p_1", "en", None, False, False, 1, error)
            return await synthesize(request, play, timeout_ms=timeout_ms)

        player = RoomPlayback(
            snapshot, render, sink, timeout_ms=100, max_wait_ms=1000, on_synthesized=done
        )
        try:
            result = await player.submit(translation(2), snapshot, sequence=2, original=original)
            assert result and result.error_code == error
            assert done.call_args.args[1].error_code == error
            original_sink.assert_not_called()
            await player.submit(
                translation(1), snapshot, sequence=1, original=original_audio(1, original_sink)
            )
            await player.drain()
            await player.submit(translation(2), snapshot, sequence=2, original=original)
            await player.drain()
            original_sink.assert_awaited_once()
            listener, request, audio = original_sink.await_args.args
            assert (listener, request.sequence, audio) == ("p_2", 2, original.pcm)
            assert order.index(("합성", 1)) < order.index(("원음", 2))
            assert sink.await_count == 3
        finally:
            await player.close()

    asyncio.run(run())


@pytest.mark.parametrize(
    "case",
    [
        "기한경과",
        "대기중만료",
        "이미들음",
        "허용철회",
        "화자퇴장",
        "재접속",
        "발화취소",
        "다른화자",
        "다른발화",
        "비공개",
        "번역실패",
        "빈번역",
        "잘린PCM",
    ],
)
def test_원음_유출과_늦은_재생을_막는다(case: str) -> None:
    async def run() -> None:
        snapshot = room()
        render = AsyncMock(side_effect=OSError)
        original_sink, sink = AsyncMock(), AsyncMock()
        allowed, heard = Mock(return_value=True), Mock(return_value=False)
        original = replace(original_audio(2, original_sink), allowed=allowed, already_heard=heard)
        translated = translation(2)
        if case == "기한경과":
            original = replace(original, play_before=monotonic() - 1)
        elif case == "다른화자":
            original = replace(original, participant_id="p_3")
        elif case == "다른발화":
            original = replace(original, utterance_id="u_3")
        elif case == "비공개":
            allowed.return_value = False
        elif case == "번역실패":
            translated = replace(translated, error_code="TRANSLATION_FAILED")
        elif case == "빈번역":
            translated = replace(translated, text=" ")
        elif case == "잘린PCM":
            original = replace(original, pcm=b"x")

        player = RoomPlayback(snapshot, render, sink, timeout_ms=100, max_wait_ms=1000)
        try:
            with patch("interpretation.playback.monotonic", return_value=monotonic()) as clock:
                await player.submit(translated, snapshot, sequence=2, original=original)
                if case == "대기중만료":
                    clock.return_value = original.play_before
                elif case == "이미들음":
                    heard.return_value = True
                elif case == "허용철회":
                    allowed.return_value = False
                elif case == "화자퇴장":
                    current = room()
                    del current.participants["p_1"]
                    await player.update(current, next_sequence=3)
                elif case == "재접속":
                    await player.update(snapshot, next_sequence=3, reconnected={"p_2"})
                elif case == "발화취소":
                    player.cancel("u_2")
                player.skip(1, "en")
                await player.drain()
            original_sink.assert_not_awaited()
            sink.assert_not_awaited()
        finally:
            await player.close()

    asyncio.run(run())


def test_취소된_앞_발화의_원음은_버리고_취소를_알린_새_발화의_원음은_보낸다() -> None:
    async def run() -> None:
        snapshot = room()
        original_sink, sink = AsyncMock(), AsyncMock()
        player = RoomPlayback(
            snapshot, AsyncMock(side_effect=OSError), sink, timeout_ms=100, max_wait_ms=1000
        )
        try:
            # 1번을 기다리는 동안 앞 지시인 2번만 취소한다.
            await player.submit(
                translation(2), snapshot, sequence=2, original=original_audio(2, original_sink)
            )
            player.cancel("u_2")
            result = await player.submit(
                replace(translation(3), is_cancel=True),
                snapshot,
                sequence=3,
                original=original_audio(3, original_sink),
            )
            assert result and result.error_code == "TTS_FAILED"
            player.skip(1, "en")
            await player.drain()
            sink.assert_not_awaited()
            original_sink.assert_awaited_once()
            listener, request, _ = original_sink.await_args.args
            assert (listener, request.utterance_id, request.is_cancel) == ("p_2", "u_3", True)
        finally:
            await player.close()

    asyncio.run(run())
