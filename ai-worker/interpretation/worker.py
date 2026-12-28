"""통화방에 들어가 언어가 다른 사람에게 통역음을 들려준다.

실행: `uv run --env-file ../.env python -m interpretation.worker dev`
"""

import asyncio
import logging
import time
import uuid
from collections.abc import Awaitable, Callable, Coroutine
from dataclasses import dataclass, replace

import aiohttp
from livekit import rtc
from livekit.agents import AgentServer, AutoSubscribe, JobContext, cli, inference
from livekit.agents.vad import VADEventType
from redis.asyncio import Redis

from interpretation.config import Settings, load_settings
from interpretation.connections import check_connections
from interpretation.dispatch import rejoin_rooms
from interpretation.fake_tts import SAMPLE_RATE_HZ, synthesize
from interpretation.player import Player
from interpretation.room_state import Participant, RoomState, watch_room_state
from interpretation.stages.stt import SttRequest, SttResult, transcribe
from interpretation.stages.translation import TranslationRequest, TranslationResult, translate
from interpretation.stages.tts import TtsResult, build_tts_request

logger = logging.getLogger(__name__)

STT_SAMPLE_RATE_HZ = 16_000
# 말끝을 무음 길이로만 정한다. 중간 인식을 함께 보는 판단은 PP-20에서 만든다.
END_OF_SPEECH_SILENCE_SECONDS = 0.5
# 쉬지 않고 말해도 이 길이마다 끊어 통역한다. 말끝까지 기다리면 듣는 사람은 그동안 아무 소리도
# 듣지 못하고, VAD는 60초 뒤의 소리를 버린다.
# shortcut: 낱말 중간에서도 끊긴다. PP-20에서 문장이 끝난 곳을 찾아 먼저 끊는다.
MAX_UTTERANCE_SECONDS = 20
# vLLM은 5초(기본값) 쉰 연결을 끊는다. 끊기는 순간에 보낸 요청은 실패하므로 우리가 먼저 버린다.
MODEL_KEEPALIVE_SECONDS = 4
# 워커의 LiveKit 속성 이름. 뒤에 화자의 참여자 ID가 붙고, 값은 통역에 실패한 언어 목록이다.
FAILED_ATTRIBUTE_PREFIX = "interpretation_failed:"

# 기본값은 통화가 끝날 때까지 한 시간을 기다린다. 배포 중에 강제로 꺼지면 LiveKit이 이탈을 알아챌
# 때까지 약 20초가 걸리므로, 바로 방에서 나와 원음으로 바뀌게 한다.
server = AgentServer(drain_timeout=1)


@dataclass(frozen=True, eq=False)
class _Connection:
    """명단에서 빠졌다가 같은 SID로 돌아와도 이전 발화는 이어받지 않는다."""

    sid: str


@dataclass
class Utterance:
    """말을 시작할 때의 방 상태와 용어집을 고정한다. 바뀐 설정은 다음 발화부터 쓴다."""

    utterance_id: str
    speaker: Participant
    room: RoomState
    # 말을 시작할 때 이미 원음으로 듣고 있던 언어
    original_langs: frozenset[str]
    # 같은 참여자가 탭을 옮겨도 이전 연결에서 시작한 말은 보내지 않는다.
    connections: dict[str, _Connection]
    # 말이 실제로 끝난 시각(`time.monotonic()`)
    ended_at: float = 0
    cancelled: bool = False


class Interpreter:
    def __init__(self, room: rtc.Room, settings: Settings, leave: Callable[[], None]) -> None:
        self._room = room
        self._stage_timeout_seconds = settings.stage_timeout_seconds
        self._original_delay_limit_seconds = settings.original_delay_limit_seconds
        self._stt_config = settings.stt
        self._translation_config = settings.translation
        self._model_session = aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(keepalive_timeout=MODEL_KEEPALIVE_SECONDS)
        )
        self._leave = leave
        self._player = Player(room, self._start)
        self._vad = inference.VAD(min_silence_duration=END_OF_SPEECH_SILENCE_SECONDS)
        self._state: RoomState | None = None
        self._sequence = 0
        self._last_utterances: dict[str, Utterance] = {}
        # 화자와 언어마다 가장 최근 발화의 번호와 실패 여부
        self._results: dict[str, dict[str, tuple[int, bool]]] = {}
        self._results_lock = asyncio.Lock()
        self._tasks: set[asyncio.Task[None]] = set()
        self._connections: dict[str, _Connection] = {}
        self._microphones: dict[str, tuple[rtc.Track, rtc.AudioStream]] = {}
        self._interpreting: dict[asyncio.Task[None], Utterance] = {}
        room.on("track_subscribed", self._on_track_subscribed)
        room.on("track_unsubscribed", self._on_track_unsubscribed)
        room.on("participant_connected", lambda _: self._update_listeners())
        room.on("participant_disconnected", lambda _: self._update_listeners())
        room.on("reconnected", self._update_listeners)
        room.on("reconnected", self._resend_failures)

    def watch(self, redis: Redis) -> None:
        self._start(watch_room_state(redis, self._room.name, self._set_state))

    def _set_state(self, state: RoomState | None) -> None:
        self._state = state
        self._update_listeners()

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        await self._model_session.close()
        await self._player.close()

    def _start(self, work: Coroutine[None, None, None]) -> asyncio.Task[None]:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._finish)
        return task

    def _finish(self, task: asyncio.Task[None]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and (error := task.exception()):
            # 고장 난 채로 남으면 원음도 통역음도 들리지 않는다. 방에서 나가면 원음으로 바뀌고
            # `rejoin_rooms`가 새 워커를 부른다. LiveKit과의 연결이 완전히 끊겼을 때도 트랙을
            # 거두지 못한 오류로 이 길을 탄다.
            logger.error("예상하지 못한 오류로 방에서 나갑니다", exc_info=error)
            self._leave()

    def _update_listeners(self) -> None:
        participants = self._state.participants if self._state else {}
        # LiveKit과 방 명단 양쪽에서 계속 확인된 연결만 이전 발화를 이어받는다.
        remotes = self._room.remote_participants
        connections: dict[str, _Connection] = {}
        for identity, remote in remotes.items():
            if identity in participants:
                previous = self._connections.get(identity)
                connections[identity] = (
                    previous if previous and previous.sid == remote.sid else _Connection(remote.sid)
                )
        for identity, previous in self._connections.items():
            if connections.get(identity) is not previous:
                # 방 상태 키만 사라졌다면 복구 뒤에도 같은 마이크를 쓸 수 있어야 한다.
                remote = remotes.get(identity)
                if remote and remote.sid == previous.sid:
                    self._cancel_speech(identity)
                else:
                    self._stop_speaker(identity)
                self._player.clear_listener(identity)
        self._connections = connections
        listeners = {
            identity: participants[identity]
            for identity in connections
            if participants[identity].interpretation_on
        }
        self._start(self._player.set_listeners(listeners))

    def _on_track_subscribed(
        self,
        track: rtc.Track,
        publication: rtc.RemoteTrackPublication,
        participant: rtc.RemoteParticipant,
    ) -> None:
        # 통역음이 다시 통역되지 않도록 사람의 마이크만 듣는다.
        if (
            participant.kind == rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD
            and publication.source == rtc.TrackSource.SOURCE_MICROPHONE
            and self._room.remote_participants.get(participant.identity) is participant
        ):
            if participant.identity in self._microphones:
                self._stop_speaker(participant.identity)
            audio = rtc.AudioStream(track, sample_rate=STT_SAMPLE_RATE_HZ, num_channels=1)
            self._microphones[participant.identity] = (track, audio)
            self._start(self._listen(audio, participant.identity))

    def _on_track_unsubscribed(
        self, track: rtc.Track, _: rtc.RemoteTrackPublication, participant: rtc.RemoteParticipant
    ) -> None:
        # 탭 이동 뒤에 이전 마이크의 해제 이벤트가 늦게 오기도 한다.
        current = self._microphones.get(participant.identity)
        if current and current[0] is track:
            self._stop_speaker(participant.identity)

    def _stop_speaker(self, identity: str) -> None:
        if mic := self._microphones.pop(identity, None):
            self._start(mic[1].aclose())
        self._cancel_speech(identity)

    def _cancel_speech(self, identity: str) -> None:
        if previous := self._last_utterances.pop(identity, None):
            previous.cancelled = True
        for task, utterance in self._interpreting.items():
            if utterance.speaker.participant_id == identity:
                utterance.cancelled = True
                task.cancel()
        self._player.cancel_speaker(identity)

    async def _listen(self, audio: rtc.AudioStream, participant_id: str) -> None:
        speech = self._vad.stream()

        async def feed() -> None:
            async for event in audio:
                speech.push_frame(event.frame)
            speech.end_input()

        feeding = asyncio.create_task(feed())
        utterance: Utterance | None = None
        pcm = bytearray()
        try:
            async for event in speech:
                current = self._microphones.get(participant_id)
                if not current or current[1] is not audio:
                    break
                if event.type == VADEventType.START_OF_SPEECH:
                    utterance = self._begin(participant_id)
                    pcm = bytearray(event.frames[0].data)
                elif not utterance:
                    continue
                elif event.type == VADEventType.INFERENCE_DONE:
                    pcm += event.frames[0].data
                    if len(pcm) >= MAX_UTTERANCE_SECONDS * STT_SAMPLE_RATE_HZ * 2:
                        self._end(utterance, pcm, time.monotonic())
                        utterance = self._begin(participant_id)
                        pcm = bytearray()
                else:
                    # 끊은 뒤로 말이 없었으면 남은 것은 말끝의 무음뿐이라 버린다.
                    if len(pcm) > round(event.silence_duration * STT_SAMPLE_RATE_HZ) * 2:
                        # 말끝은 조용해지고 0.5초 뒤에 알 수 있으므로 그만큼 뺀다.
                        self._end(utterance, pcm, time.monotonic() - event.silence_duration)
                    utterance = None
        finally:
            feeding.cancel()
            await asyncio.gather(feeding, return_exceptions=True)
            await speech.aclose()
            await audio.aclose()

    def _begin(self, participant_id: str) -> Utterance | None:
        if not self._state or participant_id not in self._room.remote_participants:
            return None  # 아직 통역음 트랙이 없어 모두 원음을 듣는다.
        speaker = self._state.participants.get(participant_id)
        if not speaker:
            logger.warning("방 상태에 없는 참여자의 말은 통역하지 못합니다: %s", participant_id)
            for listener in self._state.participants.values():
                self._record(participant_id, self._sequence, listener.listen_lang, failed=True)
            return None
        if participant_id not in self._connections:
            return None
        original_langs = self._original_langs(participant_id)
        # 통화에 아직 연결하지 않은 사람은 통역을 끈 것으로 보고, 연결하기 전의 말을 보내지 않는다.
        participants = {
            listener_id: listener
            if listener_id in self._connections
            else replace(listener, interpretation_on=False)
            for listener_id, listener in self._state.participants.items()
        }
        room = replace(self._state, participants=participants)
        return Utterance(f"u_{uuid.uuid4().hex}", speaker, room, original_langs, self._connections)

    def _end(self, utterance: Utterance, pcm: bytearray, ended_at: float) -> None:
        speaker_id = utterance.speaker.participant_id
        if self._connections.get(speaker_id) is not utterance.connections[speaker_id]:
            return
        self._sequence += 1
        utterance.ended_at = ended_at
        task = self._start(self._interpret(utterance, self._sequence, bytes(pcm)))
        self._interpreting[task] = utterance
        task.add_done_callback(self._interpreting.pop)

    def _listeners(self, utterance: Utterance) -> dict[str, Participant]:
        # 합성 조각과 대체 원음 모두 송출 직전의 연결로 제한한다.
        speaker = utterance.speaker.participant_id
        if (
            utterance.cancelled
            or self._connections.get(speaker) is not utterance.connections[speaker]
        ):
            return {}
        return {
            identity: participant
            for identity, participant in utterance.room.participants.items()
            if identity in self._connections
            and self._connections[identity] is utterance.connections.get(identity)
        }

    async def _interpret(self, utterance: Utterance, sequence: int, audio: bytes) -> None:
        speaker = utterance.speaker
        previous = self._last_utterances.get(speaker.participant_id)
        self._last_utterances[speaker.participant_id] = utterance
        listeners = utterance.room.participants.values()
        targets = {
            listener.listen_lang
            for listener in listeners
            if listener.interpretation_on
            and listener.listen_lang != speaker.speak_lang
            and listener.participant_id != speaker.participant_id
        }
        # 통역할 필요가 없는 언어는 인식을 기다리지 않고 바로 알린다(K4). 실패가 아니다.
        for language in {listener.listen_lang for listener in listeners} - targets:
            self._player.skip(sequence, language)
        stt = await self._run_stage(
            "stt",
            utterance,
            transcribe(
                SttRequest(
                    utterance_id=utterance.utterance_id,
                    participant_id=speaker.participant_id,
                    speak_lang=speaker.speak_lang,
                    is_final=True,
                    terms=utterance.room.terms,
                ),
                audio,
                config=self._stt_config,
                session=self._model_session,
            ),
            self._stage_timeout_seconds,
        )
        if utterance.cancelled:
            return
        if stt and stt.is_cancel and previous:
            # 합성을 이미 시작한 언어는 재생기가 버리고, 아직인 언어는 `_speak`가 건너뛴다.
            previous.cancelled = True
            self._player.cancel(previous.utterance_id)
        if stt and not stt.text:
            for language in targets:
                self._player.skip(sequence, language)
            return
        await asyncio.gather(
            *(self._speak(utterance, sequence, audio, stt, language) for language in targets)
        )

    async def _speak(
        self,
        utterance: Utterance,
        sequence: int,
        audio: bytes,
        stt: SttResult | None,
        target_lang: str,
    ) -> None:
        """합성, 원음 재생, `skip` 중 하나를 반드시 부른다."""
        speaker = utterance.speaker
        translation = stt and await self._run_stage(
            "translation",
            utterance,
            translate(
                TranslationRequest(
                    utterance_id=utterance.utterance_id,
                    participant_id=speaker.participant_id,
                    source_lang=speaker.speak_lang,
                    target_lang=target_lang,
                    text=stt.text,
                    game=utterance.room.game,
                    is_urgent=stt.is_urgent,
                    is_cancel=stt.is_cancel,
                    terms=utterance.room.terms,
                ),
                config=self._translation_config,
                session=self._model_session,
            ),
            self._stage_timeout_seconds,
        )
        request = translation and build_tts_request(
            translation,
            sequence=sequence,
            voice_sample_id=speaker.voice_sample_id if speaker.voice_clone_on else None,
            default_voice_id=speaker.default_voice_id,
        )
        if not request or utterance.cancelled:
            self._fall_back(utterance, sequence, audio, target_lang)
            return
        # 합성은 마지막 조각까지 넘긴 뒤에 끝나므로 제한 시간은 합성 함수가 첫 조각에만 둔다.
        synthesis = synthesize(
            request, lambda pcm: self._player.play(request, pcm, self._listeners(utterance))
        )
        tts = await self._run_stage("tts", utterance, synthesis, None)
        if not tts:
            self._fall_back(utterance, sequence, audio, target_lang)
            return
        if not utterance.cancelled:
            self._record(speaker.participant_id, sequence, target_lang, failed=False)
        logger.info(
            "통역: utterance_id=%s sequence=%d target_lang=%s",
            utterance.utterance_id,
            sequence,
            target_lang,
        )

    def _fall_back(
        self, utterance: Utterance, sequence: int, audio: bytes, target_lang: str
    ) -> None:
        """통역하지 못한 말을 원음으로 들려주고, 다음 말부터는 브라우저가 원음을 켜게 한다."""
        if utterance.cancelled:  # 취소한 말은 실패가 아니다(C5).
            self._player.skip(sequence, target_lang)
            return
        speaker_id = utterance.speaker.participant_id
        # 말하는 내내 원음이 켜져 있었으면 이미 들은 말이다.
        heard = target_lang in utterance.original_langs & self._original_langs(speaker_id)
        play_before = utterance.ended_at + self._original_delay_limit_seconds
        if heard or time.monotonic() > play_before:
            self._player.skip(sequence, target_lang)
        else:
            self._player.play_original(
                utterance.utterance_id,
                speaker_id,
                sequence,
                target_lang,
                _to_playback_rate(audio),
                self._listeners(utterance),
                play_before,
            )
        self._record(speaker_id, sequence, target_lang, failed=True)

    async def _run_stage[T: (SttResult, TranslationResult, TtsResult)](
        self, stage: str, utterance: Utterance, work: Awaitable[T], timeout_seconds: float | None
    ) -> T | None:
        """오류 코드, 예외, 시간 초과를 모두 실패로 보고 `None`을 돌려준다."""
        try:
            async with asyncio.timeout(timeout_seconds):
                result = await work
            if result.error_code is None:
                return result
            error = result.error_code
        except Exception as exception:  # noqa: BLE001
            # 예외 문구에는 대화 내용이 섞일 수 있어 종류만 남긴다.
            error = type(exception).__name__
        logger.error(
            "통역 단계가 실패했습니다: stage=%s utterance_id=%s error=%s",
            stage,
            utterance.utterance_id,
            error,
        )
        return None

    def _record(self, speaker_id: str, sequence: int, target_lang: str, *, failed: bool) -> None:
        """통역에 실패하면 그 화자의 말을 원음으로 듣도록, 성공하면 되돌리도록 알린다."""
        results = self._results.setdefault(speaker_id, {})
        last_sequence, was_failed = results.get(target_lang, (0, False))
        if sequence < last_sequence:  # 늦게 끝난 앞 발화가 최근 결과를 덮으면 안 된다.
            return
        results[target_lang] = (sequence, failed)
        if failed or was_failed:
            self._start(self._send_failures(speaker_id))

    def _failed_langs(self, speaker_id: str) -> frozenset[str]:
        results = self._results.get(speaker_id, {})
        return frozenset(lang for lang, (_, failed) in results.items() if failed)

    def _original_langs(self, speaker_id: str) -> frozenset[str]:
        """브라우저가 이 화자의 원음을 켜 둔 언어.

        보낸 속성도, 서버에서 돌아온 속성도 연결이 끊기면 사라질 수 있다.
        그래서 마지막 결과와 돌아온 속성이 모두 실패일 때만 켜졌다고 본다.
        어긋난 동안에는 두 번 들릴 수 있지만 말이 사라지지는 않는다.
        """
        attributes = self._room.local_participant.attributes
        value = attributes.get(f"{FAILED_ATTRIBUTE_PREFIX}{speaker_id}")
        return self._failed_langs(speaker_id) & frozenset(value.split(",") if value else ())

    def _resend_failures(self) -> None:
        for speaker_id in self._results:
            self._start(self._send_failures(speaker_id))

    async def _send_failures(self, speaker_id: str) -> None:
        async with self._results_lock:
            failed = ",".join(sorted(self._failed_langs(speaker_id)))
            await self._room.local_participant.set_attributes(
                {f"{FAILED_ATTRIBUTE_PREFIX}{speaker_id}": failed}
            )


def _to_playback_rate(audio: bytes) -> bytes:
    """마이크 소리(16kHz)를 통역음 트랙의 표본화율로 바꾼다. 그대로 넣으면 빠르고 높게 들린다."""
    resampler = rtc.AudioResampler(STT_SAMPLE_RATE_HZ, SAMPLE_RATE_HZ)
    frames = resampler.push(bytearray(audio)) + resampler.flush()
    return b"".join(bytes(frame.data) for frame in frames)


@server.rtc_session()
async def interpret_room(ctx: JobContext) -> None:
    settings = load_settings()
    redis = Redis.from_url(settings.redis_url)
    interpreter = Interpreter(ctx.room, settings, lambda: ctx.shutdown("통역 오류"))
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    interpreter.watch(redis)

    async def close() -> None:
        await interpreter.close()
        await redis.aclose()

    ctx.add_shutdown_callback(close)


_background: set[asyncio.Task[None]] = set()


@server.on("worker_registered")
def _on_registered(*_: object) -> None:
    # 등록되기 전에 배정을 요청하면 받을 워커가 없다. 다시 연결될 때도 불리므로 한 번만 시작한다.
    if not _background:
        _background.add(asyncio.create_task(check_connections(load_settings())))
        _background.add(asyncio.create_task(rejoin_rooms()))


if __name__ == "__main__":
    load_settings()
    cli.run_app(server)
