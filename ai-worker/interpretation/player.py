"""듣는 사람마다 통역음 트랙을 하나씩 내보낸다. 형식은 `docs/api/livekit-audio.md`에 있다.

PP-19의 재생기가 나오면 바꿀 자리다. 도착한 순서대로만 재생하고, 번호 순서와 긴급 재생은
다루지 않는다.
"""

import asyncio
import logging
import math
import time
from collections.abc import Callable, Coroutine
from dataclasses import dataclass

from livekit import rtc

from interpretation.fake_tts import SAMPLE_RATE_HZ
from interpretation.room_state import Participant
from interpretation.stages.tts import TtsRequest

logger = logging.getLogger(__name__)

FRAME_SAMPLES = SAMPLE_RATE_HZ // 50  # 20ms
FRAME_BYTES = FRAME_SAMPLES * 2

type StartTask = Callable[[Coroutine[None, None, None]], asyncio.Task[None]]


class Player:
    def __init__(self, room: rtc.Room, start_task: StartTask) -> None:
        self._room = room
        self._start_task = start_task
        self._outputs: dict[str, _Output] = {}
        self._lock = asyncio.Lock()

    async def set_listeners(self, listeners: dict[str, Participant]) -> None:
        """통역음을 들을 사람에 맞춰 트랙을 내보내거나 거둔다."""
        async with self._lock:
            for participant_id in self._outputs.keys() - listeners.keys():
                output = self._outputs.pop(participant_id)
                await output.close()
                await self._room.local_participant.unpublish_track(output.track_sid)
            self._allow_own_track_only()
            for participant_id in listeners:
                if participant_id in self._outputs:
                    continue
                source = rtc.AudioSource(SAMPLE_RATE_HZ, 1)
                publication = await self._room.local_participant.publish_track(
                    rtc.LocalAudioTrack.create_audio_track(
                        f"interpretation:{participant_id}", source
                    )
                )
                self._outputs[participant_id] = _Output(publication.sid, source, self._start_task)
                self._allow_own_track_only()

    def play(self, request: TtsRequest, pcm: bytes, participants: dict[str, Participant]) -> None:
        """`participants`는 말을 시작할 때의 참여자다."""
        self._add(
            request.utterance_id, request.participant_id, request.target_lang, pcm, participants
        )

    def play_original(
        self,
        utterance_id: str,
        participant_id: str,
        sequence: int,
        target_lang: str,
        pcm: bytes,
        participants: dict[str, Participant],
        play_before: float,
    ) -> None:
        """통역하지 못한 말을 그 번호의 통역음 자리에 넣는다. `pcm`은 합성 음성과 같은 형식이다.

        앞 음성을 기다리다 `play_before`(`time.monotonic()` 기준)를 넘기면 재생하지 않는다.
        """
        self._add(utterance_id, participant_id, target_lang, pcm, participants, play_before)

    def _add(
        self,
        utterance_id: str,
        speaker_id: str,
        target_lang: str,
        pcm: bytes,
        participants: dict[str, Participant],
        play_before: float = math.inf,
    ) -> None:
        for participant_id, output in self._outputs.items():
            # 말을 시작할 때의 설정으로 고른다. 도중에 들어온 사람에게 들어오기 전의 말을 보내지
            # 않고, 도중에 듣는 언어를 바꾼 사람에게는 통역해 둔 바꾸기 전 언어로 들려준다.
            listener = participants.get(participant_id)
            if (
                listener
                and listener.interpretation_on
                and listener.listen_lang == target_lang
                and participant_id != speaker_id
            ):
                output.add(_Sound(utterance_id, speaker_id, pcm, play_before))

    def cancel(self, utterance_id: str) -> None:
        for output in self._outputs.values():
            output.discard(lambda sound: sound.utterance_id == utterance_id)

    def cancel_speaker(self, speaker_id: str) -> None:
        for output in self._outputs.values():
            output.discard(lambda sound: sound.speaker_id == speaker_id)

    def clear_listener(self, listener_id: str) -> None:
        # 트랙 회수는 비동기지만 이전 연결의 버퍼는 재접속 전에 비워야 한다.
        if output := self._outputs.get(listener_id):
            output.discard(lambda _: True)

    def skip(self, sequence: int, target_lang: str) -> None:
        """도착한 순서대로 재생해 기다리는 번호가 없으므로 넘어갈 것도 없다."""
        logger.debug("통역음 없음: sequence=%d target_lang=%s", sequence, target_lang)

    async def close(self) -> None:
        async with self._lock:
            for output in self._outputs.values():
                await output.close()
            self._outputs.clear()

    def _allow_own_track_only(self) -> None:
        """LiveKit은 기본으로 모두에게 모든 트랙을 보내므로 각자 자기 트랙만 받게 막는다."""
        self._room.local_participant.set_track_subscription_permissions(
            allow_all_participants=False,
            participant_permissions=[
                rtc.ParticipantTrackPermission(
                    participant_identity=participant_id, allowed_track_sids=[output.track_sid]
                )
                for participant_id, output in self._outputs.items()
            ],
        )


@dataclass(eq=False)
class _Sound:
    utterance_id: str
    speaker_id: str
    pcm: bytes
    play_before: float


class _Output:
    def __init__(self, track_sid: str, source: rtc.AudioSource, start_task: StartTask) -> None:
        self.track_sid = track_sid
        self._source = source
        # 맨 앞이 재생 중이다. 합성이 도중에 실패하면 같은 발화의 원음이 뒤에 붙는다.
        self._waiting: list[_Sound] = []
        self._ready = asyncio.Event()
        self._task = start_task(self._run())

    def add(self, sound: _Sound) -> None:
        self._waiting.append(sound)
        self._ready.set()

    def discard(self, matches: Callable[[_Sound], bool]) -> None:
        playing = bool(self._waiting) and matches(self._waiting[0])
        self._waiting = [sound for sound in self._waiting if not matches(sound)]
        if playing:
            self._source.clear_queue()

    async def close(self) -> None:
        self._task.cancel()
        await asyncio.gather(self._task, return_exceptions=True)
        await self._source.aclose()

    async def _run(self) -> None:
        while True:
            while not self._waiting:
                self._ready.clear()
                await self._ready.wait()
            sound = self._waiting[0]
            pcm = sound.pcm
            if time.monotonic() > sound.play_before:
                self._waiting.remove(sound)
                continue
            for start in range(0, len(pcm), FRAME_BYTES):
                if sound not in self._waiting:
                    break
                frame = pcm[start : start + FRAME_BYTES].ljust(FRAME_BYTES, b"\0")
                await self._source.capture_frame(
                    rtc.AudioFrame(frame, SAMPLE_RATE_HZ, 1, FRAME_SAMPLES)
                )
            if sound not in self._waiting:
                # capture_frame이 끝나기 직전에 취소했다면 뒤늦게 들어온 프레임도 지운다.
                self._source.clear_queue()
                continue
            await self._source.wait_for_playout()
            if sound in self._waiting:
                self._waiting.remove(sound)
