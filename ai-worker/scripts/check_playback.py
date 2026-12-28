"""macOS에서 예시 문장 한 건을 합성하고 로컬 LiveKit을 거쳐 받은 음성을 재생한다."""

import asyncio
import io
import json
import logging
import tempfile
import threading
import time
import wave
from array import array
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from statistics import correlation
from typing import Protocol
from uuid import uuid4

from livekit import api, rtc

from interpretation.playback import RoomPlayback
from interpretation.playback_report import PlaybackReport
from interpretation.playout import SAMPLE_RATE_HZ, LiveKitOutput, SpeechAudio
from interpretation.room_snapshot import RoomSnapshot, read_room_snapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult

ROOT = Path(__file__).resolve().parents[2]
LISTENER = "p_2"


async def run_audio(*args: str) -> None:
    process = await asyncio.create_subprocess_exec(*args)
    try:
        if await process.wait():
            raise RuntimeError("로컬 음성 도구 실행에 실패했습니다.")
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


def read_wav(data: bytes) -> bytes:
    """로컬 도구가 만든 WAV에서 재생기가 받는 24 kHz 모노 PCM16만 꺼낸다."""
    with wave.open(io.BytesIO(data)) as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (SAMPLE_RATE_HZ, 1, 2):
            raise ValueError("음성 형식이 잘못됐습니다.")
        pcm = wav.readframes(wav.getnframes())
    if not any(pcm):
        raise ValueError("합성 결과가 무음입니다.")
    return pcm


async def local_voice(
    request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
) -> TtsResult:
    # 로컬 시험 문장에만 사용한다. 복제음이나 등록 샘플은 입력받지 않는다.
    voice = {"ko": "Yuna", "en": "Samantha"}.get(request.target_lang)
    if not voice or request.default_voice_id != "default_01" or request.voice_sample_id is not None:
        raise ValueError("로컬 기본음 예시가 아닙니다.")
    start = time.monotonic()
    with tempfile.TemporaryDirectory() as directory:
        path = str(Path(directory) / "example.wav")
        async with asyncio.timeout(timeout_ms / 1000):
            await run_audio(
                "/usr/bin/say",
                "-v",
                voice,
                "--file-format=WAVE",
                f"--data-format=LEI16@{SAMPLE_RATE_HZ}",
                "-o",
                path,
                request.text,
            )
        play(read_wav(await asyncio.to_thread(Path(path).read_bytes)))
    return TtsResult(
        request.utterance_id,
        request.participant_id,
        request.target_lang,
        SAMPLE_RATE_HZ,
        request.is_urgent,
        request.is_cancel,
        round((time.monotonic() - start) * 1000),
        None,
    )


def local_token(name: str, identity: str) -> str:
    settings = dict(
        line.split("=", 1)
        for line in (ROOT / ".env.example").read_text().splitlines()
        if line.startswith("LIVEKIT_")
    )
    return (
        api.AccessToken(settings["LIVEKIT_API_KEY"], settings["LIVEKIT_API_SECRET"])
        .with_identity(identity)
        .with_grants(api.VideoGrants(room_join=True, room=name))
        .to_jwt()
    )


class AudioClock(Protocol):
    outputBufferDacTime: float
    currentTime: float


def play_received(data: bytes) -> datetime:
    """장치가 보고한 첫 유효 샘플의 출력 예정 시각을 재생이 끝난 뒤 반환한다."""
    import sounddevice as sd

    position = 0
    first = None
    finished = threading.Event()
    start = next(i for i, sample in enumerate(array("h", data)) if abs(sample) >= 100)

    def write(buffer: memoryview, frames: int, clock: AudioClock, status: sd.CallbackFlags) -> None:
        nonlocal position, first
        if status.output_underflow:
            raise sd.CallbackAbort
        if first is None and position + frames > start:
            offset = (
                clock.outputBufferDacTime - clock.currentTime + (start - position) / SAMPLE_RATE_HZ
            )
            first = datetime.now(UTC) + timedelta(seconds=offset)
        buffer[:] = data[position * 2 : (position + frames) * 2].ljust(frames * 2, b"\0")
        position += frames
        if position * 2 >= len(data):
            raise sd.CallbackStop

    with sd.RawOutputStream(
        samplerate=SAMPLE_RATE_HZ,
        channels=1,
        dtype="int16",
        callback=write,
        finished_callback=finished.set,
    ):
        if not finished.wait(timeout=10) or position * 2 < len(data) or first is None:
            raise RuntimeError("수신한 문장을 끝까지 재생하지 못했습니다.")
    return first


def envelope(data: bytes) -> list[int]:
    # 압축 전후 샘플 값은 달라지므로 20ms 단위 음량의 변화로 문장 전체를 대조한다.
    samples = array("h", data)
    size = SAMPLE_RATE_HZ // 50
    return [sum(map(abs, samples[i : i + size])) for i in range(0, len(samples) - size + 1, size)]


async def example() -> tuple[RoomSnapshot, TranslationResult]:
    contracts = ROOT / "contracts"
    translation = TranslationResult(
        **json.loads((contracts / "stages/translation.result.json").read_text())
    )

    async def get(key: str) -> str:
        fixture = "state" if key.endswith(":state") else "glossary"
        return (contracts / f"redis/{fixture}.json").read_text()

    snapshot = await read_room_snapshot("r_7", get)
    return snapshot, translation


async def check() -> None:
    snapshot, translation = await example()
    report = PlaybackReport(
        translation.utterance_id, translation.target_lang, frozenset({LISTENER})
    )
    worker, listener = rtc.Room(), rtc.Room()
    source = rtc.AudioSource(SAMPLE_RATE_HZ, 1)
    output = LiveKitOutput({LISTENER: source})
    sent = b""

    async def send(listener_id: str, request: TtsRequest, pcm: bytes | SpeechAudio) -> None:
        nonlocal sent
        await output(listener_id, request, pcm)
        sent = pcm if isinstance(pcm, bytes) else bytes(pcm.pcm)

    player = RoomPlayback(
        snapshot,
        local_voice,
        send,
        timeout_ms=5000,
        max_wait_ms=500,
        on_synthesized=report.synthesized,
    )
    name = f"local-{uuid4().hex}"
    subscribed = asyncio.get_running_loop().create_future()
    listener.on("track_subscribed", lambda track, *_: subscribed.set_result(track))
    try:
        await worker.connect("ws://127.0.0.1:7880", local_token(name, "worker"))
        await listener.connect("ws://127.0.0.1:7880", local_token(name, LISTENER))
        participant = worker.local_participant
        participant.set_track_subscription_permissions(
            allow_all_participants=False,
            participant_permissions=[
                rtc.ParticipantTrackPermission(participant_identity=LISTENER, allow_all=True)
            ],
        )
        track = rtc.LocalAudioTrack.create_audio_track(f"interpretation:{LISTENER}", source)
        await participant.publish_track(track)
        stream = rtc.AudioStream(await subscribed, sample_rate=SAMPLE_RATE_HZ, num_channels=1)
        received = bytearray()
        try:
            result = await player.submit(translation, snapshot, sequence=1)
            if not result or result.error_code:
                raise RuntimeError("기본음 합성에 실패했습니다.")
            await player.drain()
            if not sent:
                raise RuntimeError("송출할 음성이 없습니다.")
            # 수신 버퍼의 앞쪽 무음과 코덱 지연까지 포함한다.
            started = False
            async for event in stream:
                received.extend(bytes(event.frame.data))
                if not started:
                    started = max(map(abs, event.frame.data), default=0) >= 100
                    # 첫 음절 직전 100ms는 남겨 두고 연결 대기 중 무음은 제외한다.
                    del received[: -SAMPLE_RATE_HZ // 5]
                if len(received) >= len(sent) + SAMPLE_RATE_HZ:
                    break
        finally:
            await stream.aclose()
        if len(received) < len(sent) or max(map(abs, array("h", received)), default=0) < 100:
            raise RuntimeError("수신 음성이 너무 짧거나 무음입니다.")
        original = envelope(sent)
        score = max(
            correlation(original, decoded[i : i + len(original)])
            for shift in range(0, SAMPLE_RATE_HZ // 25, SAMPLE_RATE_HZ // 100)
            for decoded in [envelope(received[shift:])]
            for i in range(len(decoded) - len(original) + 1)
        )
        if score < 0.85:
            raise RuntimeError(f"송수신 음량 변화가 다릅니다({score:.2f}).")
        first = await asyncio.to_thread(play_received, bytes(received))
        report.device_result(LISTENER, translation.utterance_id, played_at=first)
        print(
            f"합성 {result.duration_ms}ms, 송신 {len(sent)}B, 수신 {len(received)}B, "
            f"상관계수 {score:.2f}"
        )
        print(f"합성 종료 {report.synthesis_ended_at}, 첫 출력 추정 {report.played_at[LISTENER]}")
    finally:
        await player.close()
        await listener.disconnect()
        await worker.disconnect()
        await source.aclose()


if __name__ == "__main__":
    # 개발 서버의 ICE 연결 정보가 콘솔에 노출되지 않게 한다.
    logging.getLogger("livekit").setLevel(logging.ERROR)
    asyncio.run(asyncio.wait_for(check(), timeout=25))
