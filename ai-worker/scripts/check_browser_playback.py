"""두 합성 결과를 역순으로 전달하고 Chromium에서 실제 렌더링된 순서를 검사한다."""

import argparse
import asyncio
import json
import logging
from collections.abc import AsyncIterator, Callable
from dataclasses import replace
from datetime import UTC, datetime
from statistics import StatisticsError, correlation
from time import monotonic
from uuid import uuid4

import aiohttp
from livekit import rtc

from interpretation.playback import Completion, OriginalAudio, RoomPlayback, Sink
from interpretation.playback_report import PlaybackReport
from interpretation.playout import SAMPLE_RATE_HZ, LiveKitOutput, SpeechAudio
from interpretation.room_snapshot import RoomSnapshot
from interpretation.stages.translation import TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult
from interpretation.voice_playback import create_voice_playback
from scripts.check_playback import (
    LISTENER,
    ROOT,
    envelope,
    example,
    local_token,
    local_voice,
    read_wav,
)


def browser_player(
    snapshot: RoomSnapshot, sink: Sink, done: Completion, client: aiohttp.ClientSession, model: str
) -> RoomPlayback:
    if not model:
        return RoomPlayback(
            snapshot, local_voice, sink, timeout_ms=5000, max_wait_ms=5000, on_synthesized=done
        )
    # PP-17과 PP-22 연동 시험에서만 필요하다. 모듈이 없으면 모의 합성으로 넘기지 않는다.
    from interpretation.stages.qwen_voice import synthesize_default
    from interpretation.stages.voice import default_voice_id_for_number
    from interpretation.stages.voice_clone import VoiceClones

    async def stream(text: str, voice: str, lang: str) -> AsyncIterator[bytes]:
        async with client.post(
            "http://127.0.0.1:18717/v1/audio/speech",
            json=dict(
                model=model,
                input=text,
                voice=voice,
                lang_code=lang,
                response_format="wav",
                max_tokens=120,
                seed=17,
            ),
            allow_redirects=False,
        ) as response:
            if response.status != 200:
                raise OSError("로컬 음성 모델 요청 실패")
            wav = bytearray()
            async for chunk in response.content.iter_chunked(16384):
                wav.extend(chunk)
                if len(wav) > 2_000_000:
                    raise ValueError("시험 문장에 비해 응답이 너무 큽니다.")
        yield read_wav(bytes(wav))

    # 녹음과 인증 정보가 없는 로컬 기본음 전용 방이다.
    return create_voice_playback(
        snapshot,
        sink,
        clones=VoiceClones(snapshot.room_id, client, "http://127.0.0.1", ""),
        synthesize_default=synthesize_default,
        stream_pcm=stream,
        default_voice_id_for_number=default_voice_id_for_number,
        timeout_ms=60000,
        max_wait_ms=60000,
        on_synthesized=done,
    )


def locate(sent: bytes, levels: list[float]) -> tuple[int, float]:
    """시험용으로 이미 아는 두 문장의 음량 패턴을 찾는다. 침묵이나 모호한 결과는 제외한다."""
    expected = envelope(sent)
    size = len(expected)
    if size < 2 or not any(expected):
        raise ValueError("기준 음성이 너무 짧거나 무음입니다.")
    matches = []
    for pos in range(len(levels) - size + 1):
        try:
            score = correlation(expected, levels[pos : pos + size])
        except StatisticsError:
            continue
        matches.append((score, pos))
    best, start = max(matches, default=(0, -1))
    if best < 0.80 or any(s >= best - 0.05 and abs(i - start) >= size // 2 for s, i in matches):
        raise ValueError("수신 문장의 구간을 확인할 수 없습니다.")
    for i in range(start, start + size):
        if levels[i] >= 0.001:
            return i, best
    raise ValueError("해당 구간에 유효한 음성이 없습니다.")


async def fail_first(
    request: TtsRequest, play: Callable[[bytes], None], *, timeout_ms: int
) -> TtsResult:
    if request.sequence == 1:
        raise OSError("첫 합성 실패 시험")
    return await local_voice(request, play, timeout_ms=timeout_ms)


async def listen(
    worker: rtc.Room,
    name: str,
    source: rtc.AudioSource,
    player: RoomPlayback,
    snapshot: RoomSnapshot,
    sentences: list[TranslationResult],
    original_sink: Sink | None,
) -> dict:
    member = worker.local_participant
    member.set_track_subscription_permissions(
        allow_all_participants=False,
        participant_permissions=[
            rtc.ParticipantTrackPermission(participant_identity=LISTENER, allow_all=True)
        ],
    )
    track = rtc.LocalAudioTrack.create_audio_track(f"interpretation:{LISTENER}", source)
    publication = await member.publish_track(track)
    process = await asyncio.create_subprocess_exec(
        "node",
        str(ROOT / "frontend/scripts/listenPlayback.mjs"),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        limit=500000,
    )
    try:
        assert process.stdin and process.stdout
        config = dict(
            token=local_token(name, LISTENER), listener=LISTENER, trackSid=publication.sid
        )
        process.stdin.write(json.dumps(config).encode() + b"\n")
        if await process.stdout.readline() != b"ready\n":
            raise RuntimeError("브라우저가 통역 트랙을 준비하지 못했습니다.")
        starts = [player.capture(snapshot) for _ in sentences]
        for number in (2, 1):
            original = None
            if number == 1 and original_sink:
                # 마이크 대신 짧은 한국어 합성 예시를 사용해 첫 실패의 원음만 재전송한다.
                item = sentences[0]
                request = TtsRequest(
                    item.utterance_id,
                    item.participant_id,
                    1,
                    "ko",
                    "우리 같이 이동해요.",
                    False,
                    False,
                    None,
                    "default_01",
                )
                chunks: list[bytes] = []
                await local_voice(request, chunks.append, timeout_ms=5000)
                original = OriginalAudio(
                    utterance_id=item.utterance_id,
                    participant_id=item.participant_id,
                    pcm=b"".join(chunks),
                    play_before=monotonic() + 2,
                    allowed=lambda listener: listener == LISTENER,
                    already_heard=lambda _: False,
                    sink=original_sink,
                )
            result = await player.submit(
                sentences[number - 1], starts[number - 1], sequence=number, original=original
            )
            expected = "TTS_FAILED" if original else None
            if result is None or result.error_code != expected:
                raise RuntimeError("시험 발화 합성 실패")
        await player.drain()
        process.stdin.write(b"finish\n")
        data = await process.stdout.readline()
        if await process.wait() or not data:
            raise RuntimeError("브라우저 첫 재생 보고 미확인")
        return json.loads(data)
    finally:
        if process.stdin:
            process.stdin.close()
        if process.returncode is None:
            process.terminate()
            await process.wait()


async def check(model: str, fallback: bool = False) -> None:
    snapshot, first = await example()
    sentences = [
        replace(first, text="Let's move together."),
        replace(first, utterance_id="u_2", text="Stay here."),
    ]
    reports = {
        item.utterance_id: PlaybackReport(
            item.utterance_id, item.target_lang, frozenset({LISTENER})
        )
        for item in sentences
    }
    worker = rtc.Room()
    source = rtc.AudioSource(SAMPLE_RATE_HZ, 1)
    output = LiveKitOutput({LISTENER: source})
    sent: dict[str, bytes] = {}

    async def send(listener_id: str, request: TtsRequest, pcm: bytes | SpeechAudio) -> None:
        if request.utterance_id in sent:
            raise RuntimeError("같은 발화가 두 번 송출됐습니다.")
        sent[request.utterance_id] = b""
        await output(listener_id, request, pcm)
        # 만드는 중에 받은 음성은 송출이 끝나야 문장 전체가 된다.
        sent[request.utterance_id] = pcm if isinstance(pcm, bytes) else bytes(pcm.pcm)

    def done(request: TtsRequest, result: TtsResult) -> None:
        reports[request.utterance_id].synthesized(request, result)

    name = f"local-{uuid4().hex}"
    async with aiohttp.ClientSession() as client:
        player = (
            RoomPlayback(
                snapshot, fail_first, send, timeout_ms=5000, max_wait_ms=5000, on_synthesized=done
            )
            if fallback
            else browser_player(snapshot, send, done, client, model)
        )
        try:
            await worker.connect("ws://127.0.0.1:7880", local_token(name, "worker"))
            result = await listen(
                worker, name, source, player, snapshot, sentences, send if fallback else None
            )
        finally:
            await player.close()
            await worker.disconnect()
            await source.aclose()

    if not result["active"] or not result["contextTime"] or list(sent) != list(reports):
        raise RuntimeError("브라우저 출력 또는 송신 순서 미확인")
    if not result["levels"]:
        raise RuntimeError("기기 출력이 확인되지 않았습니다.")
    times, levels = zip(*result["levels"], strict=True)
    previous = -1
    for key, report in reports.items():
        start, score = locate(sent[key], levels)
        if start <= previous:
            raise RuntimeError("브라우저 재생 순서 오류")
        previous = start
        # 제어 메시지나 트랙 구독 시각을 쓰지 않고 실제 렌더링한 구간을 장치 시계로 환산한다.
        timestamp = result["outputTime"] / 1000 + times[start] - result["contextTime"]
        if report.status(LISTENER) == "tts_failed":
            print(f"{key} 합성 실패 후 원음 출력 확인, 상관계수 {score:.2f}")
            continue
        report.device_result(LISTENER, key, played_at=datetime.fromtimestamp(timestamp, UTC))
        print(
            f"{key} 합성 종료 {report.synthesis_ended_at}, "
            f"첫 출력 추정 {report.played_at[LISTENER]}, 상관계수 {score:.2f}"
        )


if __name__ == "__main__":
    logging.getLogger("livekit").setLevel(logging.ERROR)
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--model", default="")
    mode.add_argument("--fallback", action="store_true")
    args = parser.parse_args()
    asyncio.run(asyncio.wait_for(check(args.model, args.fallback), timeout=150))
