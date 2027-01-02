"""통화방에 들어가 언어가 다른 사람에게 통역음을 들려준다.

실행: `uv run --env-file ../.env python -m interpretation.worker dev`
"""

import asyncio
import faulthandler
import json
import logging
import time
import uuid
from array import array
from collections.abc import Awaitable, Callable, Coroutine, Mapping, Set
from dataclasses import asdict, dataclass, field, replace
from functools import partial

import aiohttp
from livekit import rtc
from livekit.agents import (
    AgentServer,
    AutoSubscribe,
    JobContext,
    JobExecutorType,
    cli,
    inference,
)
from livekit.agents.vad import VADEventType
from redis.asyncio import Redis

from interpretation import diagnostics
from interpretation.agent_reply import AgentReplies
from interpretation.config import Settings, load_settings, voice_clone_token
from interpretation.connections import check_connections
from interpretation.directive import Directive, Previous, Rules, decide_directive
from interpretation.directive import Turn as SpokenTurn
from interpretation.dispatch import rejoin_rooms
from interpretation.latency import Latency, Outcome, Voice, ms_since
from interpretation.listener_tracks import AGENT_ID, ListenerTracks
from interpretation.playback import OriginalAudio, RoomPlayback, Synthesizer, UtteranceStart
from interpretation.playback_timing import PlaybackTiming
from interpretation.playout import SAMPLE_RATE_HZ, LiveKitOutput, TrackKey
from interpretation.quality_reports import QualityReports
from interpretation.room_snapshot import RoomSnapshot
from interpretation.room_state import Participant, RoomState, watch_room_state
from interpretation.stages.qwen_voice import synthesize_default
from interpretation.stages.stt import SttRequest, SttResult, transcribe
from interpretation.stages.translation import TranslationRequest, TranslationResult, translate
from interpretation.stages.tts import SpeechStream, TtsRequest, TtsResult
from interpretation.stages.voice import default_voice_id_for_number
from interpretation.stages.voice_clone import VoiceClones
from interpretation.voice_command import (
    CALL_SECONDS,
    VERDICT_SECONDS,
    Reply,
    Speech,
    Turn,
    VoiceCommands,
    split_answer,
    split_call,
)
from interpretation.voice_playback import create_voice_playback

logger = logging.getLogger(__name__)

STT_SAMPLE_RATE_HZ = 16_000
# 말끝을 무음 길이로만 정한다. 중간 인식을 함께 보는 판단은 PP-20에서 만든다.
END_OF_SPEECH_SILENCE_SECONDS = 0.5
# 말끝인지 확인하는 동안 인식과 번역을 미리 한다. 이보다 짧으면 낱말 사이에 쉴 때마다 모델을
# 부른다.
PREPARE_SILENCE_SECONDS = 0.2
# 쉬지 않고 말해도 이 길이마다 끊어 통역한다. 말끝까지 기다리면 듣는 사람은 그동안 아무 소리도
# 듣지 못하고, VAD는 60초 뒤의 소리를 버린다.
# shortcut: 낱말 중간에서도 끊긴다. PP-20에서 문장이 끝난 곳을 찾아 먼저 끊는다.
MAX_UTTERANCE_SECONDS = 20
# vLLM은 5초(기본값) 쉰 연결을 끊는다. 끊기는 순간에 보낸 요청은 실패하므로 우리가 먼저 버린다.
MODEL_KEEPALIVE_SECONDS = 4
# 언어를 바꾸기 전에 시작한 말이 끝났는지 이 간격으로 확인하고 쓰지 않는 트랙을 거둔다.
WITHDRAW_CHECK_SECONDS = 0.2
# 음성 명령의 답은 다 만든 뒤에 들려준다. 짧은 한 문장이라 나눠 받지 않는다.
REPLY_TIMEOUT_MS = 10_000
# 워커의 LiveKit 속성 이름. 뒤에 화자의 참여자 ID가 붙고, 값은 통역에 실패한 언어 목록이다.
FAILED_ATTRIBUTE_PREFIX = "interpretation_failed:"
# 뒤에 참여자 ID가 붙고, 값은 지금 통역에 쓰는 그 사람의 `말하는 언어,듣는 언어`다.
LANGS_ATTRIBUTE_PREFIX = "interpretation_langs:"

# 기본값은 통화가 끝날 때까지 한 시간을 기다린다. 배포 중에 강제로 꺼지면 LiveKit이 이탈을 알아챌
# 때까지 약 20초가 걸리므로, 바로 방에서 나와 원음으로 바뀌게 한다.
server = AgentServer(drain_timeout=1)


@dataclass(eq=False)
class _Connection:
    """명단에서 빠졌다가 같은 SID로 돌아와도 이전 발화는 이어받지 않는다."""

    sid: str
    shortcut_cutoff_ms: int = 0


# 단계의 결과와, 그동안 남긴 진단 기록
type _Traced[T] = tuple[T | None, dict[str, diagnostics.Value]]


@dataclass(frozen=True)
class _Heard:
    # 글에서 호출어가 든 명령은 이미 빠져 있다. 답할 차례의 말은 답인지 아직 몰라 전체가 들어 있다.
    stt: SttResult
    speech: Speech


@dataclass(frozen=True)
class _Before:
    """판별할 때 본 같은 화자의 앞말. 아직 없으면 `utterance`가 비어 있다."""

    utterance: "Utterance | None"
    # 아직 다 듣지 못한 사람이 있다.
    pending: bool
    # 듣기 시작한 사람이 있어 취소했다는 말도 들려줘야 한다.
    heard: bool


@dataclass(frozen=True)
class _Judgement:
    directive: Directive
    before: _Before
    duration_ms: int

    @property
    def silent(self) -> bool:
        """들려줄 것이 없다. 앞말을 이미 들은 사람이 있으면 취소했다는 말도 들려줘야 한다."""
        directive = self.directive
        return directive.action == "cancel_only" and directive.is_cancel and not self.before.heard


@dataclass
class _Draft:
    """말이 이어지면 버린다. 말끝이 확인될 때까지 재생기와 브라우저에는 아무것도 알리지 않는다."""

    stt: asyncio.Task[_Traced[_Heard]]
    # 여기에만 두어, 말이 이어져 버리면 긴급·취소 판별도 함께 사라진다.
    judgement: asyncio.Task[_Judgement | None]
    translations: dict[str, asyncio.Task[_Traced[TranslationResult]]]

    def discard(self) -> None:
        for task in (self.stt, self.judgement, *self.translations.values()):
            task.cancel()


@dataclass
class Utterance:
    """말을 시작할 때의 방 상태와 용어집을 고정한다. 바뀐 설정은 다음 발화부터 쓴다."""

    utterance_id: str
    speaker: Participant
    # 화자가 탭을 옮겨도 이전 연결에서 시작한 말은 보내지 않는다.
    connection: _Connection
    room: RoomState
    # 재생기가 같은 순간을 고정한 것. 이 발화를 들을 사람은 이것으로 정한다.
    start: UtteranceStart
    # 말하는 사이 동의를 철회하면 거짓이 되어 원음도 보내지 않는다.
    original_allowed: Callable[[str], bool]
    # 말하는 내내 원음이 켜져 있던 사람. 말을 시작할 때와 끝났을 때 모두 켜져 있어야 한다.
    original_listeners: frozenset[str]
    # 받아쓸 소리가 시작된 시각(`time.monotonic()`). 말 앞의 조용한 구간부터 센다.
    started_at: float
    # 말이 실제로 끝난 시각(`time.monotonic()`)
    ended_at: float = 0
    # 말끝이 확인될 때 정하는 재생 번호
    sequence: int = 0
    # 인식한 원문. 같은 화자의 다음 말이 이 말을 취소하는지 판별할 때 쓴다. 로그에 남기지 않는다.
    text: str = field(default="", repr=False)
    # 인식과 판별이 끝났다. 실패했거나 버린 말도 포함한다. 같은 화자의 다음 말이 기다린다.
    recognized: asyncio.Event = field(default_factory=asyncio.Event)
    # 말을 시작할 때나 끝났을 때 원음이 켜져 있던 사람. 일부만 들었어도 넣는다.
    heard_original: frozenset[str] = frozenset()
    # 워커가 보낸 통역음이나 원음을 듣기 시작한 사람이 있다. 실시간 원음은 `heard_original`로 본다.
    heard: bool = False
    cancelled: bool = False
    forced_end: bool = False
    # 말끝을 확인하기 전에 미리 시작한 인식과 번역
    draft: _Draft | None = None
    # 번역이 끝난 언어와 번역문. 실패한 언어는 빈 글이다.
    translations: dict[str, str] = field(default_factory=dict)
    # 말이 시작됐다고 알게 된 시각(`time.monotonic()`). 답할 차례인지는 이때를 기준으로 정한다.
    begun_at: float = field(default_factory=time.monotonic)
    # 말하는 사이에 시간이 지나거나 질문이 끝나도 바꾸지 않는다.
    turn: Turn | None = None
    # 명령이나 답이 들어 있어 대체 원음을 보내지 않는다. 소리에서 그 부분만 잘라낼 수 없다.
    private: bool = False
    # 재생 번호. 답할 차례의 말은 통역할 글을 정한 뒤에 매긴다. 미리 매기면 그동안 다른 사람의
    # 통역까지 이 번호를 기다린다.
    sequence: int | None = None
    # 명령인지 대화인지 정하고 번호도 매겼거나, 버린 말이다. 같은 사람의 다음 말이 기다린다.
    decided: asyncio.Event = field(default_factory=asyncio.Event)


class DeadlineClones(VoiceClones):
    """재생을 시작할 때까지, 통역에 준 시간에서 인식과 번역이 쓰고 남은 만큼만 준다."""

    def __init__(
        self, room_id: str, session: aiohttp.ClientSession, api_base_url: str, token: str
    ) -> None:
        super().__init__(room_id, session, api_base_url, token)
        # 발화 번호와 언어마다 통역을 포기할 시각(`time.monotonic()`)
        self.deadlines: dict[tuple[int, str], float] = {}

    async def synthesize(
        self,
        request: TtsRequest,
        play: Callable[[bytes], None],
        *,
        default: Synthesizer,
        timeout_ms: int,
    ) -> TtsResult:
        # 재생을 기다리던 복제음을 기본음으로 다시 만들 때는 마감이 없어 처음부터 다시 잰다.
        if deadline := self.deadlines.get((request.sequence, request.target_lang)):
            timeout_ms = min(timeout_ms, -ms_since(deadline))
        if trace := diagnostics.current.get():
            trace.fields["tts_budget_ms"] = max(0, timeout_ms)
        return await super().synthesize(request, play, default=default, timeout_ms=timeout_ms)


class Interpreter:
    def __init__(self, room: rtc.Room, settings: Settings, leave: Callable[[], None]) -> None:
        self._room = room
        self._limit_seconds = settings.interpretation_limit_seconds
        self._original_delay_limit_seconds = settings.original_delay_limit_seconds
        self._stt_config = settings.stt
        self._translation_config = settings.translation
        self._model_session = aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(keepalive_timeout=MODEL_KEEPALIVE_SECONDS)
        )
        self._leave = leave
        self._api_base_url = settings.api_base_url
        self._tracks = ListenerTracks(room)
        self._output = LiveKitOutput(self._tracks.sources)
        # 둘 다 방에 연결하고 방 상태를 처음 읽은 뒤에 만든다.
        self._clones: DeadlineClones | None = None
        self._player: RoomPlayback | None = None
        # 재생기에 마지막으로 알린 방 상태. 통역음 트랙이 없는 사람은 통역을 끈 것으로 적는다.
        self._played_state: RoomState | None = None
        self._listeners_lock = asyncio.Lock()
        self._withdraw_scheduled = False
        self._latencies: dict[tuple[int, str], Latency] = {}
        self._reports = QualityReports(
            self._model_session, settings.api_base_url, voice_clone_token()
        )
        self._timing = PlaybackTiming(
            room,
            # 방 이름은 연결한 뒤에야 안다.
            lambda output_at, data: self._reports.add_playback(room.name, output_at, data),
        )
        self._commands = VoiceCommands(
            self._model_session, settings.api_base_url, voice_clone_token(), self._say_reply
        )
        self._replies = AgentReplies(
            self._tracks, self._output, self._open_reply_track, self._synthesize_reply
        )
        self._vad = inference.VAD(min_silence_duration=END_OF_SPEECH_SILENCE_SECONDS)
        self._state: RoomState | None = None
        self._sequence = 0
        # 워커가 바뀌면 앞 워커가 통역한 말은 취소할 수 없으므로 판별 함수가 구분하게 한다.
        self._epoch = uuid.uuid4().hex
        # 화자마다 마지막으로 인식에 성공한 말. 글이 없는 소리는 취소할 대상이 아니다.
        self._last_utterances: dict[str, Utterance] = {}
        # 이 방에서 지금 모델 서버에 보낸 번역 수
        self._translating = 0
        # 화자마다 아직 말끝이 오지 않은 발화
        self._speaking: dict[str, Utterance] = {}
        # 화자와 언어마다 가장 최근 발화의 번호와 실패 여부
        self._results: dict[str, dict[str, tuple[int, bool]]] = {}
        self._attributes_lock = asyncio.Lock()
        self._tasks: set[asyncio.Task[object]] = set()
        self._connections: dict[str, _Connection] = {}
        self._microphones: dict[str, tuple[rtc.Track, rtc.AudioStream]] = {}
        self._interpreting: dict[asyncio.Task[None], Utterance] = {}
        room.on("track_muted", self._muted)
        room.on("track_subscribed", self._on_track_subscribed)
        room.on("track_unsubscribed", self._on_track_unsubscribed)
        room.on("participant_connected", lambda _: self._update_listeners())
        room.on("participant_disconnected", lambda _: self._update_listeners())
        room.on("reconnecting", self._cancel_shortcuts)
        room.on("reconnected", self._update_listeners)
        room.on("reconnected", self._resend_failures)

    def wake(self, request: rtc.RpcInvocationData) -> str:
        """LiveKit이 확인한 발신자의 현재 마이크에만 명령 대기를 연다."""
        try:
            data = json.loads(request.payload)
        except (ValueError, RecursionError):
            return "unavailable"
        if not isinstance(data, dict) or type(data.get("sent_at_ms")) is not int:
            return "unavailable"
        # 지연된 요청이 도착한 시점부터 새로 5초를 열면 일반 대화가 명령으로 넘어간다.
        age_ms = time.time_ns() // 1_000_000 - data["sent_at_ms"]
        if not -1000 <= age_ms < CALL_SECONDS * 1000:
            return "unavailable"
        identity = request.caller_identity
        participant = self._room.remote_participants.get(identity)
        connection = self._connections.get(identity)
        mic = self._microphones.get(identity)
        if (
            not participant
            or participant.kind != rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD
            or not connection
            or connection.sid != participant.sid
            or data.get("participant_sid") != connection.sid
            or data["sent_at_ms"] <= connection.shortcut_cutoff_ms
            or not self._played_state
            or identity not in self._played_state.participants
            or not mic
            or mic[0].muted
        ):
            return "unavailable"
        # 앞 발화의 명령 판정이 늦게 도착해 새 대기를 취소하는 경우를 막는다.
        if identity in self._speaking or any(
            utterance.connection is connection and not utterance.decided.is_set()
            for utterance in self._interpreting.values()
        ):
            return "busy"
        if not self._commands.shortcut(identity, time.monotonic(), max(0, age_ms) / 1000):
            return "busy"
        return "ready"

    def _cancel_shortcut(self, identity: str) -> None:
        self._commands.cancel_shortcut(identity)
        # 같은 SID로 음소거를 풀어도 이전에 보낸 요청을 뒤늦게 수락하지 않는다.
        if connection := self._connections.get(identity):
            connection.shortcut_cutoff_ms = time.time_ns() // 1_000_000

    def _cancel_shortcuts(self) -> None:
        for identity in self._connections:
            self._cancel_shortcut(identity)

    def _muted(
        self, participant: rtc.RemoteParticipant, publication: rtc.RemoteTrackPublication
    ) -> None:
        if publication.source == rtc.TrackSource.SOURCE_MICROPHONE:
            self._cancel_shortcut(participant.identity)

    def watch(self, redis: Redis) -> None:
        self._start(
            watch_room_state(redis, self._room.name, self._set_state, self._commands.pending_ended)
        )
        self._start(self._reports.run())

    def _set_state(self, state: RoomState | None) -> None:
        self._state = state
        self._update_listeners()
        if self._player and self._played_state:
            participants = self._played_state.participants.copy()
            revoked = self._remove_revoked_clones(participants)
            if revoked:
                self._played_state = replace(self._played_state, participants=participants)
                self._player.revoke_clones(revoked)

    def _clone_allowed(self, speaker: str, sample: str) -> bool:
        person = self._state.participants.get(speaker) if self._state else None
        return bool(person and person.voice_clone_on and person.voice_sample_id == sample)

    def _remove_revoked_clones(self, participants: dict[str, Participant]) -> set[str]:
        revoked = set()
        for key, person in participants.items():
            if (
                person.voice_clone_on
                and person.voice_sample_id
                and not self._clone_allowed(key, person.voice_sample_id)
            ):
                participants[key] = replace(person, voice_clone_on=False, voice_sample_id=None)
                revoked.add(key)
        return revoked

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        if self._player:
            await self._player.close()
        # 아직 답을 받지 못한 측정도 기록으로 남기고 나서 마지막으로 보낸다.
        await self._timing.close()
        await self._reports.close()
        await self._tracks.close()
        await self._model_session.close()

    def _start[T](self, work: Coroutine[None, None, T]) -> asyncio.Task[T]:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._finish)
        return task

    def _finish(self, task: asyncio.Task[object]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and (error := task.exception()):
            self._give_up(error)

    def _give_up(self, error: BaseException) -> None:
        # 고장 난 채로 남으면 원음도 통역음도 들리지 않는다. 방에서 나가면 원음으로 바뀌고
        # `rejoin_rooms`가 새 워커를 부른다. LiveKit과의 연결이 완전히 끊겼을 때도 트랙을
        # 거두지 못한 오류로 이 길을 탄다.
        logger.error("예상하지 못한 오류로 방에서 나갑니다", exc_info=error)
        self._leave()

    def _update_listeners(self) -> None:
        participants = self._state.participants if self._state else {}
        # 방 상태를 잠시 읽지 못했을 때는 나간 것이 아니다.
        if self._state:
            self._reports.forget_texts(participants.keys())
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
                self._commands.forget(identity)
                # 방 상태 키만 사라졌다면 복구 뒤에도 같은 마이크를 쓸 수 있어야 한다.
                remote = remotes.get(identity)
                if remote and remote.sid == previous.sid:
                    self._cancel_speech(identity)
                else:
                    self._stop_speaker(identity)
        reconnected = {
            identity
            for identity, connection in connections.items()
            if self._connections.get(identity) is not connection
        }
        self._connections = connections
        self._start(self._sync_listeners(reconnected))

    async def _sync_listeners(self, reconnected: Set[str]) -> None:
        """방 상태와 LiveKit 연결에 맞춰 통역음 트랙과 재생기의 청자를 함께 바꾼다."""
        async with self._listeners_lock:
            state = self._state
            if not state:
                if not self._played_state:
                    return  # 아직 방 상태를 읽지 못했다.
                state = replace(self._played_state, participants={})
            connected = self._room.remote_participants.keys()
            listener_ids = {
                participant_id
                for participant_id, participant in state.participants.items()
                if participant.interpretation_on and participant_id in connected
            }
            participants = {
                participant_id: participant
                if participant_id in listener_ids
                else replace(participant, interpretation_on=False)
                for participant_id, participant in state.participants.items()
            }
            await self._tracks.withdraw(
                {key for key in self._tracks.sources if key[0] in reconnected}
            )
            # 재생기는 청자를 알게 되면 바로 송출할 수 있으므로 트랙이 먼저 있어야 한다.
            keys = _track_keys(participants, connected)
            added = {listener_id for listener_id, _ in keys - self._tracks.sources.keys()}
            await self._tracks.publish(keys)
            for listener_id in added:
                self._timing.prepare(listener_id)
            # 트랙을 기다리던 중 철회된 권한을 이전 방 상태로 되살리지 않는다.
            self._remove_revoked_clones(participants)
            self._played_state = replace(state, participants=participants)
            self._start(self._send_langs())
            snapshot = _to_snapshot(self._room.name, self._played_state)
            next_sequence = self._sequence + 1
            if self._player:
                await self._player.update(
                    snapshot, next_sequence=next_sequence, reconnected=reconnected
                )
            else:
                limit_ms = round(self._limit_seconds * 1000)
                self._clones = DeadlineClones(
                    self._room.name, self._model_session, self._api_base_url, voice_clone_token()
                )
                self._player = create_voice_playback(
                    snapshot,
                    partial(self._play, "interpreted"),
                    clones=self._clones,
                    synthesize_default=synthesize_default,
                    fetch_wav=self._clones.speech.fetch_wav,
                    stream_pcm=self._clones.speech.stream_default,
                    default_voice_id_for_number=default_voice_id_for_number,
                    timeout_ms=limit_ms,
                    # 앞말의 결과는 늦어도 이 시간 안에 나온다.
                    max_wait_ms=limit_ms,
                    next_sequence=next_sequence,
                    on_synthesized=self._on_synthesized,
                )
            await self._withdraw_unused()

    async def _withdraw_unused(self) -> None:
        """쓰지 않는 트랙을 거둔다. 남겨 두면 브라우저가 통역 중으로 알고 원음을 켜지 않는다.

        언어가 바뀌기 전에 시작한 말은 이전 언어로 끝까지 들려주고 나서 거둔다.
        """
        participants = self._played_state.participants
        connected = self._room.remote_participants.keys()
        replies = {(identity, AGENT_ID) for identity in participants.keys() & connected}
        unused = self._tracks.sources.keys() - _track_keys(participants, connected) - replies
        finishing = {
            (listener_id, speaker_id)
            for listener_id, speaker_id in unused
            if speaker_id in connected
            and (listener := participants.get(listener_id))
            and listener.interpretation_on
            and self._is_finishing(listener_id, speaker_id)
        }
        await self._tracks.withdraw(unused - finishing)
        if finishing and not self._withdraw_scheduled:
            self._withdraw_scheduled = True
            self._start(self._withdraw_later())

    async def _withdraw_later(self) -> None:
        await asyncio.sleep(WITHDRAW_CHECK_SECONDS)
        self._withdraw_scheduled = False
        async with self._listeners_lock:
            await self._withdraw_unused()

    def _is_finishing(self, listener_id: str, speaker_id: str) -> bool:
        """언어가 바뀌기 전에 시작해 아직 다 들려주지 못한 말이 있다."""
        started = [
            *self._interpreting.values(),
            *filter(None, [self._speaking.get(speaker_id)]),
        ]
        return self._player.is_sending(listener_id, speaker_id) or any(
            utterance.speaker.participant_id == speaker_id
            and not utterance.cancelled
            and (listener := utterance.room.participants.get(listener_id))
            and _needs_interpretation(listener, utterance.speaker)
            for utterance in started
        )

    async def _play(
        self,
        outcome: Outcome,
        listener_id: str,
        request: TtsRequest,
        pcm: bytes | SpeechStream,
    ) -> None:
        if (
            outcome == "interpreted"
            and request.voice_sample_id
            and not self._clone_allowed(request.participant_id, request.voice_sample_id)
        ):
            return
        key = listener_id, request.participant_id
        source = self._tracks.sources.get(key)
        if not source:
            return  # 차례를 기다리는 사이에 나갔거나 통역을 껐다.
        last = self._last_utterances.get(request.participant_id)
        if last and last.utterance_id == request.utterance_id:
            last.heard = True
        # 진단 로그와 DB의 송출 시작 시각이 어긋나지 않도록 한 번만 읽는다.
        output_at = time.monotonic()
        if trace := diagnostics.current.get():
            trace.fields["path"] = outcome
            trace.mark("output_attempt_at_ms", output_at)
        voice = None
        if outcome == "interpreted":
            voice = "clone" if request.voice_sample_id else "default"
        self._log_latency(request.sequence, request.target_lang, outcome, voice, output_at)
        try:
            with self._timing.sending(
                key,
                self._tracks.track_sid(key),
                request,
                output_at,
                pcm,
                measured=outcome == "interpreted",
            ):
                await self._output(listener_id, request, pcm)
        except Exception as error:  # noqa: BLE001 - LiveKit capture_frame도 일반 Exception을 쓴다.
            # 재생 도중에 나가거나 통역을 끄면 트랙이 바뀌어 나는 오류라 넘어간다.
            if trace := diagnostics.current.get():
                diagnostics.note_error(error)
                trace.fields.update(
                    outcome="delivery_failed",
                    failed_stage="delivery",
                    error_code="TRACK_CHANGED"
                    if self._tracks.sources.get(key) is not source
                    else "DELIVERY_FAILED",
                )
            if self._tracks.sources.get(key) is source:
                self._give_up(error)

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
        self._cancel_shortcut(identity)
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
        if self._player:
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
                    pcm = bytearray(event.frames[0].data)
                    utterance = self._begin(participant_id, pcm)
                elif not utterance:
                    continue
                elif event.type == VADEventType.INFERENCE_DONE:
                    pcm += event.frames[0].data
                    self._prepare(utterance, pcm, event.raw_accumulated_silence)
                    if len(pcm) >= MAX_UTTERANCE_SECONDS * STT_SAMPLE_RATE_HZ * 2:
                        utterance.forced_end = True
                        self._end(utterance, pcm, time.monotonic())
                        utterance = self._begin(participant_id)
                        pcm = bytearray()
                else:
                    # 끊은 뒤로 말이 없었으면 남은 것은 말끝의 무음뿐이라 버린다.
                    if _has_speech(pcm, event.silence_duration):
                        # 말끝은 조용해지고 0.5초 뒤에 알 수 있으므로 그만큼 뺀다.
                        self._end(utterance, pcm, time.monotonic() - event.silence_duration)
                    else:
                        self._stop_speaking(utterance)
                    utterance = None
        finally:
            if utterance:
                self._stop_speaking(utterance)
                if utterance.draft:
                    utterance.draft.discard()
            feeding.cancel()
            await asyncio.gather(feeding, return_exceptions=True)
            await speech.aclose()
            await audio.aclose()

    def _begin(self, participant_id: str, heard: bytes | bytearray = b"") -> Utterance | None:
        """`heard`는 말이 시작됐다고 알기 전에 이미 들은 소리다."""
        room = self._played_state
        if not room or participant_id not in self._room.remote_participants:
            return None  # 아직 통역음 트랙이 없어 모두 원음을 듣는다.
        speaker = room.participants.get(participant_id)
        if not speaker:
            logger.warning("방 상태에 없는 참여자의 말은 통역하지 못합니다: %s", participant_id)
            for listener in room.participants.values():
                self._record(participant_id, self._sequence, listener.listen_lang, failed=True)
            return None
        connection = self._connections.get(participant_id)
        if not connection:
            return None
        # 참여자 설정은 트랙을 만든 뒤에 쓰지만 게임과 용어는 트랙과 상관없어 바로 쓴다.
        # 연결은 방 상태가 있는 동안만 남아 있으므로 여기서는 `_state`가 비어 있지 않다.
        latest = self._state
        room = replace(
            room,
            glossary_version=latest.glossary_version,
            game=latest.game,
            map=latest.map,
            terms=latest.terms,
            glossary_error=latest.glossary_error,
        )
        utterance = Utterance(
            f"u_{uuid.uuid4().hex}",
            speaker,
            connection,
            room,
            self._player.capture(_to_snapshot(self._room.name, room)),
            self._clones.guard_original(participant_id, lambda _: True),
            self._original_listeners(participant_id),
            time.monotonic() - len(heard) / (STT_SAMPLE_RATE_HZ * 2),
        )
        # 음성 감지가 돌려주는 앞 무음은 키를 누르기 전까지 포함할 수 있다.
        # 키 대기는 감지 시점에 한 번만 배정해 이전 발화를 뒤늦게 명령으로 바꾸지 않는다.
        turn = self._commands.turn_at(participant_id, time.monotonic())
        if turn and turn.shortcut:
            utterance.turn = turn
            self._commands.take(participant_id, turn)
        else:
            self._find_turn(utterance)
        self._speaking[participant_id] = utterance
        return utterance

    def _find_turn(self, utterance: Utterance) -> None:
        """“핑퐁아”만 부른 앞말을 늦게 알아들었을 수 있어 말을 시작한 뒤에도 다시 확인한다."""
        if not utterance.turn:
            turn = self._commands.turn_at(utterance.speaker.participant_id, utterance.begun_at)
            if turn and not turn.shortcut:
                utterance.turn = turn

    def _undecided(self, utterance: Utterance) -> list[Utterance]:
        """같은 사람이 먼저 한 말 가운데 명령인지 대화인지 아직 정하지 않은 것."""
        return [
            earlier
            for earlier in self._interpreting.values()
            if earlier.speaker.participant_id == utterance.speaker.participant_id
            and earlier.begun_at < utterance.begun_at
            and not earlier.decided.is_set()
        ]

    def _is_connected(self, utterance: Utterance) -> bool:
        return self._connections.get(utterance.speaker.participant_id) is utterance.connection

    def _prepare(self, utterance: Utterance, pcm: bytearray, silence: float) -> None:
        """잠깐 쉬면 인식과 번역을 미리 시작하고, 말이 이어지면 버린다."""
        connected = self._is_connected(utterance)
        if utterance.draft:
            if not silence or not connected:
                utterance.draft.discard()
                utterance.draft = None
            return
        # 명단에서 빠진 사람의 소리는 모델 서버로 보내지 않는다.
        if not connected or silence < PREPARE_SILENCE_SECONDS or not _has_speech(pcm, silence):
            return
        languages = _target_langs(utterance)
        if not languages:
            return
        utterance.ended_at = time.monotonic() - silence
        stt = self._start(_traced(utterance, partial(self._hear, utterance, bytes(pcm))))
        judgement = self._start(self._judge_draft(utterance, stt))
        utterance.draft = _Draft(
            stt,
            judgement,
            {
                language: self._start(
                    _traced(
                        utterance,
                        partial(self._translate_draft, utterance, stt, judgement, language),
                    )
                )
                for language in languages
            },
        )

    async def _judge_draft(
        self, utterance: Utterance, recognition: asyncio.Task[_Traced[_Heard]]
    ) -> _Judgement | None:
        heard, _ = await asyncio.shield(recognition)
        if not heard or not heard.stt.text:
            return None
        before = await self._before(utterance)
        # 번호는 말끝이 확인돼야 정해진다. 앞말보다 큰지만 보므로 다음 번호를 넘긴다.
        return self._judge(utterance, heard.stt.text, self._sequence + 1, before)

    async def _translate_draft(
        self,
        utterance: Utterance,
        recognition: asyncio.Task[_Traced[_Heard]],
        judging: asyncio.Task[_Judgement | None],
        target_lang: str,
    ) -> TranslationResult | None:
        # 번역 하나를 버려도 다른 언어가 함께 쓰는 인식과 판별은 멈추지 않는다.
        heard, _ = await asyncio.shield(recognition)
        judgement = await asyncio.shield(judging)
        if not heard or not judgement or judgement.silent:
            return None
        return await self._translate(utterance, heard.stt, judgement.directive, target_lang)

    async def _before(self, utterance: Utterance) -> _Before:
        speaker_id = utterance.speaker.participant_id
        # 아직 인식 중인 앞말을 건너뛰면 그보다 오래된 지시를 취소할 수 있다.
        for earlier in list(self._interpreting.values()):
            if (
                earlier.speaker.participant_id == speaker_id
                and earlier.started_at < utterance.started_at
            ):
                await earlier.recognized.wait()
        last = self._last_utterances.get(speaker_id)
        # “핑퐁아”만 부른 뒤의 “취소해”는 서버가 명령이 아니라고 해도 누구에게 한 말인지 모른다.
        # 앞말이 없는 것처럼 판별해 팀에 한 말을 지우지 않는다.
        just_called = utterance.turn and not utterance.turn.command_id
        if not last or just_called:
            return _Before(None, pending=False, heard=False)
        # 번역 중인 말은 재생기가 모르고, 재생을 기다리는 말은 워커가 모른다. 화자 단위로 보면
        # 인식에 실패해 원음으로 나가는 다음 소리 때문에 다 들은 말도 남은 것으로 잘못 안다.
        pending = any(
            item is last for item in self._interpreting.values()
        ) or self._player.is_pending(last.utterance_id)
        # 앞말은 실시간 원음으로 들었지만 이번 말은 통역해야 들을 수 있는 사람
        missed = (last.heard_original & _listeners(utterance).keys()) - utterance.original_listeners
        return _Before(last, pending, last.heard or bool(missed))

    def _judge(self, utterance: Utterance, text: str, sequence: int, before: _Before) -> _Judgement:
        """실패하면 긴급·취소 표시를 끄고 앞말을 그대로 둔다."""
        started_at = time.monotonic()
        last = before.utterance
        try:
            directive = decide_directive(
                self._spoken_turn(utterance, text, sequence),
                Previous(self._spoken_turn(last, last.text, last.sequence), before.pending)
                if last
                else None,
                rules=Rules(utterance.room.game, utterance.speaker.speak_lang),
            )
            if directive.is_cancel and not (
                last and directive.cancel_target_id == last.utterance_id
            ):
                # 무엇을 취소하는지 확실하지 않으면 지우지 않고 이번 말도 들려준다.
                directive = replace(
                    directive, action="translate", is_cancel=False, cancel_target_id=None
                )
        except Exception as error:  # noqa: BLE001 - 판별이 고장 나도 통역은 계속한다.
            # 예외 문구에는 대화 내용이 섞일 수 있어 종류만 남긴다.
            self._log_failure("directive", utterance.utterance_id, type(error).__name__)
            directive = Directive()
        return _Judgement(directive, before, ms_since(started_at))

    def _spoken_turn(self, utterance: Utterance, text: str, sequence: int) -> SpokenTurn:
        return SpokenTurn(
            room_id=self._room.name,
            worker_epoch=self._epoch,
            participant_id=utterance.speaker.participant_id,
            speaker_sid=utterance.connection.sid,
            utterance_id=utterance.utterance_id,
            sequence=sequence,
            text=text,
        )

    async def _confirm(self, utterance: Utterance, stt: SttResult) -> Directive | None:
        """말끝이 확인된 말의 판별을 확정하고 앞말을 취소한다. 들려줄 것이 없으면 `None`이다."""
        draft = utterance.draft
        drafted = await draft.judgement if draft else None
        # 앞말의 상태를 읽은 뒤로는 취소할 때까지 `await`하지 않는다. 그사이 들리기 시작할 수 있다.
        before = await self._before(utterance)
        # 미리 판별한 뒤에 앞말을 다 들었거나 듣기 시작했으면 결과가 달라질 수 있다.
        judgement = (
            drafted
            if drafted and drafted.before == before
            else self._judge(utterance, stt.text, utterance.sequence, before)
        )
        if draft and drafted and drafted.silent and not judgement.silent:
            draft.discard()  # 들려줄 것이 없다고 보고 번역하지 않았다. 지금 번역한다.
            utterance.draft = None
        directive = judgement.directive
        if trace := diagnostics.current.get():
            trace.fields.update(
                action=directive.action,
                is_urgent=int(directive.is_urgent),
                is_cancel=int(directive.is_cancel),
                directive_ms=judgement.duration_ms,
            )
        if directive.is_cancel:
            self._cancel_utterance(before.utterance)
        utterance.text = stt.text
        self._last_utterances[utterance.speaker.participant_id] = utterance
        return None if judgement.silent else directive

    def _cancel_utterance(self, utterance: Utterance) -> None:
        """취소한 말의 통역을 멈춘다. 재생 중이면 남은 소리도 끊는다."""
        utterance.cancelled = True
        # 번역이 끝날 때까지 두면 이 번호를 기다리느라 다른 사람의 뒷말까지 늦어진다.
        for task, interpreting in self._interpreting.items():
            if interpreting is utterance:
                task.cancel()
        self._player.cancel(utterance.utterance_id)
        # 합성까지 마치고 차례를 기다리던 말은 번역 작업이 이미 끝나 여기서만 남길 수 있다.
        for sequence, language in list(self._latencies):
            if sequence == utterance.sequence:
                self._log_latency(sequence, language, "skipped")

    def _stop_speaking(self, utterance: Utterance) -> None:
        # 탭을 옮긴 뒤 이전 마이크가 늦게 정리되면 새 마이크의 말이 이미 시작됐을 수 있다.
        if self._speaking.get(utterance.speaker.participant_id) is utterance:
            del self._speaking[utterance.speaker.participant_id]

    def _end(self, utterance: Utterance, pcm: bytearray, ended_at: float) -> None:
        self._stop_speaking(utterance)
        if not self._is_connected(utterance):
            if utterance.draft:
                utterance.draft.discard()
            return
        utterance.ended_at = ended_at
        original_listeners = self._original_listeners(utterance.speaker.participant_id)
        utterance.heard_original = utterance.original_listeners | original_listeners
        utterance.original_listeners &= original_listeners
        if _target_langs(utterance):
            self._timing.speech_ended(
                utterance.utterance_id,
                utterance.speaker.participant_id,
                utterance.speaker.speak_lang,
                ended_at,
                forced_end=utterance.forced_end,
            )
        self._find_turn(utterance)
        self._commands.take(utterance.speaker.participant_id, utterance.turn)
        # 같은 사람의 말은 말한 순서대로 들려야 하므로 번호 없는 앞말이 있으면 함께 미룬다.
        if not utterance.turn and not self._undecided(utterance):
            self._number(utterance)
        task = self._start(self._interpret(utterance, bytes(pcm)))
        self._interpreting[task] = utterance
        task.add_done_callback(self._interpreted)

    def _number(self, utterance: Utterance) -> int:
        """재생 번호를 매긴다. 그 뒤에는 언어마다 재생기의 `submit`이나 `skip`을 꼭 부른다."""
        self._sequence += 1
        utterance.sequence = self._sequence
        listeners = utterance.room.participants.values()
        # 통역할 필요가 없는 언어는 인식을 기다리지 않고 바로 알린다(K4). 실패가 아니다.
        for language in {person.listen_lang for person in listeners} - _target_langs(utterance):
            self._player.skip(self._sequence, language, snapshot=utterance.start)
        return self._sequence

    def _interpreted(self, task: asyncio.Task[None]) -> None:
        utterance = self._interpreting.pop(task)
        utterance.decided.set()
        if utterance.draft:
            utterance.draft.discard()  # 쓰지 않은 번역이 남아 있으면 멈춘다.
        utterance.recognized.set()  # 인식하다 멈춘 말을 다음 말이 계속 기다리지 않게 한다.
        # 화자의 마지막 말은 다음 말이 취소할 수 있어 계속 들고 있다. 번역문은 더 쓰지 않는다.
        utterance.draft = None
        utterance.translations.clear()
        if task.cancelled() and utterance.sequence is not None:
            # 번호를 비워 두면 재생기가 기다리느라 다른 사람의 뒷말이 늦어진다.
            for language in {person.listen_lang for person in utterance.room.participants.values()}:
                self._skip(utterance, utterance.sequence, language)

    async def _hear(self, utterance: Utterance, audio: bytes) -> _Heard | None:
        """번역을 시작하기 전에 명령을 가려낸다. 나중에 가려내면 명령이 번역 모델로 나간다."""
        stt = await self._recognize(utterance, audio)
        for earlier in self._undecided(utterance):
            await earlier.decided.wait()
        self._find_turn(utterance)
        if not stt:
            return None
        if utterance.turn and utterance.turn.shortcut and stt.text:
            # 뒷문장에 호출어가 또 나와도 단축키로 시작한 첫 문장을 통역하지 않는다.
            first = split_answer(stt.text)
            lang = utterance.speaker.speak_lang
            explicit = split_call(first.command or "", lang)
            later = split_call(first.talk, lang)
            speech = Speech(
                later.talk if later else first.talk,
                explicit.command if explicit else first.command,
                called=True,
            )
            return _Heard(replace(stt, text=speech.talk), speech)
        if speech := split_call(stt.text, utterance.speaker.speak_lang):
            return _Heard(replace(stt, text=speech.talk), speech)
        if utterance.turn and stt.text:
            return _Heard(stt, split_answer(stt.text))
        return _Heard(stt, Speech(stt.text))

    async def _decide(self, utterance: Utterance, heard: _Heard | None) -> SttResult | None:
        """명령과 답은 API 서버로 보내고, 팀에 통역할 글만 남긴 인식 결과를 돌려준다."""
        speaker, turn = utterance.speaker, utterance.turn
        self._commands.take(speaker.participant_id, turn)
        if not heard or heard.speech.command is None:
            if turn:
                # 답일 가능성이 높으므로 무슨 말인지 몰라도 대체 원음은 보내지 않는다.
                utterance.private = True
                if not turn.shortcut:
                    self._commands.put_back(speaker.participant_id, turn)
            return heard and heard.stt
        utterance.private = True
        self._start(self._replies.prepare(speaker.participant_id))
        speech = heard.speech
        if not speech.command:
            self._commands.called(speaker.participant_id, utterance.ended_at)
            return heard.stt
        sending = self._start(
            self._commands.send(
                self._room.name,
                utterance.utterance_id,
                speaker,
                speech,
                turn,
                partial(self._is_connected, utterance),
                utterance.decided.is_set,
            )
        )
        if speech.called:
            return heard.stt
        remaining = utterance.ended_at + VERDICT_SECONDS - time.monotonic()
        await asyncio.wait({sending}, timeout=max(0, remaining))
        if (
            not sending.result()
            if sending.done()
            else self._commands.give_up(speaker, speech, turn)
        ):
            utterance.private = False
            return heard.stt
        if utterance.draft:
            # 미리 한 번역에는 답이 섞여 있다. 남은 대화만 다시 번역한다.
            utterance.draft.discard()
            utterance.draft = None
        return replace(heard.stt, text=speech.talk)

    async def _interpret(self, utterance: Utterance, audio: bytes) -> None:
        endpoint_ms = ms_since(utterance.ended_at)
        speaker = utterance.speaker
        targets = _target_langs(utterance)
        with diagnostics.recording(
            "utterance",
            utterance.utterance_id,
            utterance.ended_at,
            source_lang=speaker.speak_lang,
            endpoint_at_ms=endpoint_ms,
            end_reason="length_limit" if utterance.forced_end else "vad",
            target_count=len(targets),
            provider_mode=self._stt_config.provider,
        ) as trace:
            waiting_since = time.monotonic()
            if utterance.draft:
                heard, fields = await utterance.draft.stt
                trace.fields.update(fields)
            else:
                heard = await self._hear(utterance, audio)
            stt_ms = ms_since(waiting_since)
            trace.fields["outcome"] = (
                "failed"
                if heard is None
                else "empty"
                if not heard.stt.text and not heard.speech.called
                else "success"
            )
            stt = await self._decide(utterance, heard)
            sequence = utterance.sequence or self._number(utterance)
            utterance.decided.set()
            if utterance.private and stt and not stt.text:
                # 명령뿐인 말은 통역 기록에도, 다음 말이 취소할 대상에도 넣지 않는다.
                for language in targets:
                    self._player.skip(sequence, language, snapshot=utterance.start)
                return
            # 명령과 답을 뺀 글로만 판별한다. 앞말보다 뒤인지 보려면 재생 번호도 있어야 한다.
            directive = await self._confirm(utterance, stt) if stt and stt.text else Directive()
            utterance.recognized.set()
        for language in targets:
            self._latencies[sequence, language] = Latency(
                sequence,
                utterance.utterance_id,
                speaker.speak_lang,
                language,
                utterance.ended_at,
                endpoint_ms,
                len(audio) // (STT_SAMPLE_RATE_HZ * 2 // 1000),
                stt_ms if stt else None,
            )
        if utterance.cancelled or (stt and not stt.text) or directive is None:
            for language in targets:
                self._skip(utterance, sequence, language)
            return
        if not targets:
            return
        original = None
        if not utterance.private:
            original = OriginalAudio(
                utterance_id=utterance.utterance_id,
                participant_id=speaker.participant_id,
                pcm=_to_playback_rate(_trim_lead(audio)),
                play_before=utterance.ended_at + self._original_delay_limit_seconds,
                allowed=utterance.original_allowed,
                already_heard=partial(self._already_heard, utterance, sequence),
                sink=partial(self._play, "original"),
            )
        await asyncio.gather(
            *(
                self._speak(utterance, sequence, stt, directive, language, original)
                for language in targets
            )
        )

    async def _speak(
        self,
        utterance: Utterance,
        sequence: int,
        stt: SttResult | None,
        directive: Directive,
        target_lang: str,
        original: OriginalAudio | None,
    ) -> None:
        """재생기의 `submit`과 `skip` 중 하나를 반드시 부른다. 빠지면 뒷말이 그만큼 기다린다."""
        speaker = utterance.speaker
        with diagnostics.recording(
            "synthesis",
            utterance.utterance_id,
            utterance.ended_at,
            target_lang=target_lang,
            provider_mode=self._translation_config.provider,
        ) as trace:
            waiting_since = time.monotonic()
            if stt and utterance.draft:
                translation, fields = await utterance.draft.translations[target_lang]
                trace.fields.update(fields)
            else:
                translation = stt and await self._translate(utterance, stt, directive, target_lang)
            if utterance.cancelled:  # 취소한 말은 실패가 아니다(C5).
                trace.fields["outcome"] = "cancelled"
                self._skip(utterance, sequence, target_lang)
                return
            self._translated(utterance, stt, target_lang, translation)
            latency = self._latencies[sequence, target_lang]
            latency.translate = ms_since(waiting_since) if translation else None
            if not translation or not translation.text.strip():
                latency.failed_stage = "translation" if stt else "stt"
                trace.fields["outcome"] = "failed" if stt else "skipped"
                if stt and "error_code" not in trace.fields:
                    trace.fields.update(error_code="TRANSLATION_EMPTY", failed_stage="translation")
                self._player.skip(
                    sequence, target_lang, snapshot=utterance.start, original=original
                )
                self._record(speaker.participant_id, sequence, target_lang, failed=True)
                if not original:
                    self._log_latency(sequence, target_lang, "skipped")
                return
            # 미리 번역한 뒤에 판별이 바뀌었을 수 있다. 두 표시는 번역문에 영향을 주지 않는다.
            translation = replace(
                translation, is_urgent=directive.is_urgent, is_cancel=directive.is_cancel
            )
            key = sequence, target_lang
            self._clones.deadlines[key] = utterance.ended_at + self._limit_seconds
            try:
                # 합성에 실패하면 재생기가 같은 차례에 원음을 넣는다. 여기서 또 넣으면 두 번 들린다.
                trace.mark("tts_submit_at_ms")
                tts = await self._player.submit(
                    translation, utterance.start, sequence=sequence, original=original
                )
            finally:
                self._clones.deadlines.pop(key, None)
            # 그사이 취소했거나 들을 사람이 모두 나갔거나, 동의가 없어 원음도 보내지 않는 말이다.
            if not tts or not tts.error_code:
                trace.mark("tts_end_at_ms")  # 실패한 시각은 `_synthesis_ms`가 남겼다.
            trace.fields["outcome"] = (
                "skipped" if not tts else "failed" if tts.error_code else "success"
            )
            if tts and tts.error_code:
                trace.fields.update(
                    error_code=tts.error_code,
                    failed_stage="tts",
                    timeout_scope="tts" if tts.error_code == "TTS_TIMEOUT" else None,
                )
            if not tts or (
                tts.error_code
                and not (original and utterance.original_allowed(speaker.participant_id))
            ):
                self._log_latency(sequence, target_lang, "skipped")

    def _translated(
        self,
        utterance: Utterance,
        stt: SttResult | None,
        target_lang: str,
        translation: TranslationResult | None,
    ) -> None:
        """마지막 언어의 번역이 끝나면 글을 한 번만 보낸다. 합성과 재생을 기다리지 않는다."""
        utterance.translations[target_lang] = translation.text.strip() if translation else ""
        if not stt or utterance.translations.keys() != _target_langs(utterance):
            return
        if translations := {lang: text for lang, text in utterance.translations.items() if text}:
            heard = _listeners(utterance).items()
            self._reports.add_utterance(
                self._room.name,
                utterance.utterance_id,
                utterance.speaker.participant_id,
                utterance.started_at,
                utterance.speaker.speak_lang,
                stt.text,
                translations,
                {person: lang for person, lang in heard if lang in translations},
            )

    def _on_synthesized(self, request: TtsRequest, result: TtsResult) -> None:
        """재생을 시작할 만큼 합성했을 때와, 그 전이나 재생 도중에 합성이 실패했을 때 불린다."""
        key = request.sequence, request.target_lang
        # 재생을 시작한 뒤 복제가 철회되어 기본음을 다시 만들 때는 처음부터 다시 잰다.
        self._clones.deadlines.pop(key, None)
        synthesis_ms = _synthesis_ms(result)
        if latency := self._latencies.get(key):
            latency.tts = synthesis_ms
            latency.failed_stage = "tts" if result.error_code else None
        if result.error_code:
            self._log_failure("tts", request.utterance_id, result.error_code)
        else:
            logger.info(
                "통역: utterance_id=%s sequence=%d target_lang=%s voice=%s",
                request.utterance_id,
                request.sequence,
                request.target_lang,
                "clone" if request.voice_sample_id else "default",
            )
        self._record(
            request.participant_id,
            request.sequence,
            request.target_lang,
            failed=result.error_code is not None,
        )

    def _say_reply(self, participant_id: str, reply: Reply) -> None:
        listener = self._played_state and self._played_state.participants.get(participant_id)
        if listener and participant_id in self._connections:
            self._start(self._replies.say(listener, reply))

    async def _open_reply_track(self, listener_id: str) -> None:
        async with self._listeners_lock:
            if listener_id in self._connections:
                await self._tracks.publish({(listener_id, AGENT_ID)})

    async def _synthesize_reply(
        self, request: TtsRequest, play: Callable[[bytes], None]
    ) -> TtsResult:
        return await synthesize_default(
            request, play, fetch_wav=self._clones.speech.fetch_wav, timeout_ms=REPLY_TIMEOUT_MS
        )

    def _skip(self, utterance: Utterance, sequence: int, target_lang: str) -> None:
        self._player.skip(sequence, target_lang, snapshot=utterance.start)
        self._log_latency(sequence, target_lang, "skipped")

    def _already_heard(self, utterance: Utterance, sequence: int, listener_id: str) -> bool:
        """말하는 내내 브라우저가 원음을 켜 두었으면 참이다. 재생기는 그 말의 원음을 넣지 않는다."""
        target_lang = utterance.room.participants[listener_id].listen_lang
        speaker_id = utterance.speaker.participant_id
        heard = listener_id in utterance.original_listeners and target_lang in self._original_langs(
            speaker_id
        )
        if heard:
            self._log_latency(sequence, target_lang, "live")
        elif time.monotonic() >= utterance.ended_at + self._original_delay_limit_seconds:
            self._log_latency(sequence, target_lang, "skipped")  # 앞 음성을 기다리다 늦었다.
        return heard

    def _log_latency(
        self,
        sequence: int,
        target_lang: str,
        outcome: Outcome,
        voice: Voice | None = None,
        output_at: float | None = None,
    ) -> None:
        # 같은 언어를 듣는 사람이 여럿이면 가장 먼저 들은 사람만 남긴다.
        if latency := self._latencies.pop((sequence, target_lang), None):
            latency.voice = voice
            total_ms = latency.log(outcome, output_at)
            self._reports.add(self._room.name, latency, outcome, total_ms)

    async def _recognize(self, utterance: Utterance, audio: bytes) -> SttResult | None:
        return await self._run_stage(
            "stt",
            utterance,
            transcribe(
                SttRequest(
                    utterance_id=utterance.utterance_id,
                    participant_id=utterance.speaker.participant_id,
                    speak_lang=utterance.speaker.speak_lang,
                    is_final=True,
                    terms=utterance.room.terms,
                ),
                audio,
                config=self._stt_config,
                session=self._model_session,
            ),
        )

    async def _translate(
        self, utterance: Utterance, stt: SttResult, directive: Directive, target_lang: str
    ) -> TranslationResult | None:
        self._translating += 1
        if trace := diagnostics.current.get():
            # 동시에 보낸 번역이 많을 때 긴급한 말이 늦어지는지 비교한다.
            trace.fields.update(
                is_urgent=int(directive.is_urgent), active_translations=self._translating
            )
        try:
            return await self._run_stage(
                "translation",
                utterance,
                translate(
                    TranslationRequest(
                        utterance_id=utterance.utterance_id,
                        participant_id=utterance.speaker.participant_id,
                        source_lang=utterance.speaker.speak_lang,
                        target_lang=target_lang,
                        text=stt.text,
                        game=utterance.room.game,
                        is_urgent=directive.is_urgent,
                        is_cancel=directive.is_cancel,
                        terms=utterance.room.terms,
                    ),
                    config=self._translation_config,
                    session=self._model_session,
                ),
            )
        finally:
            self._translating -= 1

    async def _run_stage[T: (SttResult, TranslationResult)](
        self, stage: str, utterance: Utterance, work: Awaitable[T]
    ) -> T | None:
        """오류 코드, 예외, 시간 초과를 모두 실패로 보고 `None`을 돌려준다."""
        trace = diagnostics.current.get()
        budget = utterance.ended_at + self._limit_seconds - time.monotonic()
        if trace:
            trace.mark(stage + "_start_at_ms")
            config = self._stt_config if stage == "stt" else self._translation_config
            trace.fields.update(
                remaining_budget_ms=max(0, round(budget * 1000)), stage_timeout_ms=config.timeout_ms
            )
        deadline = asyncio.timeout(budget)
        try:
            async with deadline:
                result = await work
            if result.error_code is None:
                return result
            error = result.error_code
        except Exception as exception:  # noqa: BLE001
            # 예외 문구에는 대화 내용이 섞일 수 있어 종류만 남긴다.
            diagnostics.note_error(exception)
            error = type(exception).__name__
        finally:
            if trace:
                trace.mark(stage + "_end_at_ms")
        if trace:
            scope = None
            if error == "TimeoutError":
                scope = "overall" if deadline.expired() else "unknown"
            elif error == stage.upper() + "_TIMEOUT":
                scope = "stage"
            trace.fields.update(
                error_code=stage.upper() + ("_TIMEOUT" if scope else "_FAILED"),
                failed_stage=stage,
                timeout_scope=scope,
            )
        self._log_failure(stage, utterance.utterance_id, error)
        return None

    def _log_failure(self, stage: str, utterance_id: str, error: str) -> None:
        logger.error(
            "통역 단계가 실패했습니다: stage=%s utterance_id=%s error=%s",
            stage,
            utterance_id,
            error,
        )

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

    def _original_listeners(self, speaker_id: str) -> frozenset[str]:
        """지금 브라우저가 이 화자의 원음을 켜 둔 사람.

        브라우저는 자기가 저장한 언어가 아니라 워커가 알린 언어로 판단한다. 바뀐 언어가 아직
        전달되지 않았으면 켜졌는지 알 수 없으므로 꺼진 것으로 본다.
        """
        attributes = self._room.local_participant.attributes
        participants = {
            participant_id: participant
            for participant_id, participant in self._played_state.participants.items()
            if attributes.get(f"{LANGS_ATTRIBUTE_PREFIX}{participant_id}")
            == _applied_langs(participant)
        }
        if not (speaker := participants.get(speaker_id)):
            return frozenset()
        failed = self._original_langs(speaker_id)
        return frozenset(
            listener_id
            for listener_id, listener in participants.items()
            if listener.listen_lang in failed or not _needs_interpretation(listener, speaker)
        )

    def _original_langs(self, speaker_id: str) -> frozenset[str]:
        """이 화자의 말을 원음으로 듣게 한 언어.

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
        async with self._attributes_lock:
            failed = ",".join(sorted(self._failed_langs(speaker_id)))
            await self._room.local_participant.set_attributes(
                {f"{FAILED_ATTRIBUTE_PREFIX}{speaker_id}": failed}
            )

    async def _send_langs(self) -> None:
        """지금 통역에 쓰는 언어를 알린다. 바뀐 언어는 웹과 워커에 서로 다른 때에 도착한다."""
        async with self._attributes_lock:
            await self._room.local_participant.set_attributes(
                {
                    f"{LANGS_ATTRIBUTE_PREFIX}{participant_id}": _applied_langs(participant)
                    for participant_id, participant in self._played_state.participants.items()
                }
            )


def _applied_langs(participant: Participant) -> str:
    return f"{participant.speak_lang},{participant.listen_lang}"


async def _traced[T](utterance: Utterance, work: Callable[[], Awaitable[T | None]]) -> _Traced[T]:
    """발화 기록은 말끝이 확인된 뒤에 시작하므로, 그 전에 잰 시각을 따로 모아 돌려준다."""
    trace = diagnostics.Trace(utterance.ended_at)
    diagnostics.current.set(trace)  # 이 작업 안에서만 보인다.
    return await work(), trace.fields


def _synthesis_ms(result: TtsResult) -> int:
    """합성을 맡긴 때부터 재생할 만큼 모이거나 실패할 때까지 걸린 시간.

    따로 재면 진단 로그와 DB의 값이 달라지므로 진단 로그에 남긴 시각으로 계산한다.
    """
    trace = diagnostics.current.get()
    if trace and result.error_code:
        trace.mark("tts_end_at_ms")
    fields = trace.fields if trace else {}
    started = fields.get("tts_submit_at_ms")
    ended = fields.get("tts_end_at_ms" if result.error_code else "tts_ready_at_ms")
    if not isinstance(started, int) or not isinstance(ended, int):
        # 합성하는 사이 복제가 철회되어 재생기가 기본음으로 다시 만든 말은 로그에 시각이 없다.
        return result.duration_ms
    return ended - started


def _needs_interpretation(listener: Participant, speaker: Participant) -> bool:
    return (
        listener.interpretation_on
        and listener.listen_lang != speaker.speak_lang
        and listener.participant_id != speaker.participant_id
    )


def _listeners(utterance: Utterance) -> dict[str, str]:
    """이 말을 통역해 들려줄 사람과 그 언어. 말하는 도중에 언어를 바꿔도 이 말은 그대로다."""
    return {
        listener.participant_id: listener.listen_lang
        for listener in utterance.room.participants.values()
        if _needs_interpretation(listener, utterance.speaker)
    }


def _track_keys(participants: Mapping[str, Participant], connected: Set[str]) -> set[TrackKey]:
    """통역음을 들려줄 (듣는 사람, 말하는 사람). 같은 언어면 원음으로 들으므로 트랙이 없다."""
    return {
        (listener_id, speaker_id)
        for listener_id, listener in participants.items()
        for speaker_id, speaker in participants.items()
        if speaker_id in connected and _needs_interpretation(listener, speaker)
    }


def _target_langs(utterance: Utterance) -> set[str]:
    """이 말을 통역해 들려줄 언어."""
    return set(_listeners(utterance).values())


def _has_speech(pcm: bytearray, silence: float) -> bool:
    """강제로 끊은 뒤 말이 없었으면 모인 소리는 말끝의 무음뿐이다."""
    return len(pcm) > round(silence * STT_SAMPLE_RATE_HZ) * 2


def _to_snapshot(room_id: str, state: RoomState) -> RoomSnapshot:
    """재생기가 받는 형식으로 바꾼다."""
    participants = {key: asdict(participant) for key, participant in state.participants.items()}
    return RoomSnapshot(
        room_id,
        state.version,
        state.glossary_version,
        state.game,
        participants,
        state.terms,
        state.glossary_error,
        state.map,
    )


def _trim_lead(audio: bytes) -> bytes:
    """VAD가 말 앞에 붙인 여백 0.5초에서 조용한 부분을 뺀다. 그대로 두면 그만큼 늦게 들린다."""
    samples = array("h", audio)
    frame = STT_SAMPLE_RATE_HZ // 50  # 20ms
    loud = 0
    while loud < 25 and max(map(abs, samples[loud * frame : (loud + 1) * frame]), default=0) < 500:
        loud += 1
    # 작게 시작하는 첫소리가 잘리지 않게 0.1초는 남긴다.
    return audio[max(loud - 5, 0) * frame * 2 :]


def _to_playback_rate(audio: bytes) -> bytes:
    """마이크 소리(16kHz)를 통역음 트랙의 표본화율로 바꾼다. 그대로 넣으면 빠르고 높게 들린다."""
    resampler = rtc.AudioResampler(STT_SAMPLE_RATE_HZ, SAMPLE_RATE_HZ)
    frames = resampler.push(bytearray(audio)) + resampler.flush()
    return b"".join(bytes(frame.data) for frame in frames)


def _subscribe_microphones(room: rtc.Room) -> None:
    """통역할 마이크만 받는다. 화면 공유 소리는 통역에 쓰지 않는다."""
    for participant in room.remote_participants.values():
        for publication in participant.track_publications.values():
            if publication.source == rtc.TrackSource.SOURCE_MICROPHONE:
                publication.set_subscribed(True)


@server.rtc_session()
async def interpret_room(ctx: JobContext) -> None:
    settings = load_settings()
    redis = Redis.from_url(settings.redis_url)
    interpreter = Interpreter(ctx.room, settings, lambda: ctx.shutdown("통역 오류"))
    ctx.room.on("track_published", lambda *_: _subscribe_microphones(ctx.room))
    # 완전히 다시 연결되면 SDK가 구독을 되살리지 않아 마이크 소리가 끊긴다.
    ctx.room.on("reconnected", lambda: _subscribe_microphones(ctx.room))
    await ctx.connect(auto_subscribe=AutoSubscribe.SUBSCRIBE_NONE)
    try:
        ctx.room.local_participant.register_rpc_method("agent.wake", interpreter.wake)
    except Exception as error:  # noqa: BLE001 - 단축키 등록 실패로 통역과 호출어가 멈추면 안 된다.
        logger.warning("에이전트 단축키 등록 실패: %s", type(error).__name__)
    _subscribe_microphones(ctx.room)
    interpreter.watch(redis)
    # Windows에서는 작업이 주 프로세스의 스레드로 돌아 여기서 끝내면 다른 방까지 꺼진다.
    stall_guard = (
        asyncio.create_task(_exit_when_stalled())
        if ctx.proc.executor_type is JobExecutorType.PROCESS
        else None
    )

    async def close() -> None:
        await interpreter.close()
        await redis.aclose()
        if stall_guard:
            stall_guard.cancel()

    ctx.add_shutdown_callback(close)


_background: set[asyncio.Task[None]] = set()


# 이벤트 루프가 이만큼 멈추면 작업 프로세스를 끝낸다. 멈춘 동안에도 LiveKit은 무음을 계속 보내므로
# 브라우저는 통역 중으로 보고 원음을 켜지 않는다. 라이브러리는 60초가 지나야 끝낸다.
STALL_SECONDS = 3
STALL_CHECK_SECONDS = 0.5


async def _exit_when_stalled() -> None:
    """취소할 때까지 종료 예약을 뒤로 미룬다. 이벤트 루프가 멈추면 미루지 못해 프로세스가 끝난다."""
    try:
        while True:
            # 기록에는 파일, 함수 이름, 줄 번호만 남고 변수 값은 남지 않는다.
            faulthandler.dump_traceback_later(STALL_SECONDS + STALL_CHECK_SECONDS, exit=True)
            await asyncio.sleep(STALL_CHECK_SECONDS)
    finally:
        faulthandler.cancel_dump_traceback_later()


def _running_identities() -> set[str]:
    return {job.accept_arguments.identity for job in server.active_jobs}


@server.on("worker_registered")
def _on_registered(*_: object) -> None:
    # 등록되기 전에 배정을 요청하면 받을 워커가 없다. 다시 연결될 때도 불리므로 한 번만 시작한다.
    if not _background:
        _background.add(asyncio.create_task(check_connections(load_settings())))
        _background.add(asyncio.create_task(rejoin_rooms(_running_identities)))


if __name__ == "__main__":
    load_settings()
    cli.run_app(server)
