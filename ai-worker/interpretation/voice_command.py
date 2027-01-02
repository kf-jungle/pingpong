"""음성 명령을 대화와 나누고 API 서버로 보낸다. 명령의 해석과 실행은 API 서버가 한다.

나누는 규칙과 그 이유는 `docs/features/PP-36.md`에 있다.
"""

import asyncio
import logging
import re
import time
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass

import aiohttp

from interpretation.latency import ms_since
from interpretation.room_state import Participant

logger = logging.getLogger(__name__)

# 시간은 모두 임시값이다. 실제 명령을 연결해 잰 뒤 정한다.
# 호출어만 부른 뒤 이 시간 안에 시작한 말을 명령으로 본다.
# 동의 안내(`roomEntryNotice.ts`)에도 적은 시간이라, 늘리면 안내와 그 버전을 함께 고친다.
CALL_SECONDS = 5
# API 서버는 10초 동안 답이 없으면 질문을 끝내고 알린다. 그 알림을 잃어도 이때부터는 대화로 본다.
ANSWER_SECONDS = 12
# 말끝부터 이만큼 지나면 답인지 더 기다리지 않는다. 더 기다리면 통역할 시간이 모자란다.
VERDICT_SECONDS = 1.5
# 답은 이름, 번호, 승낙, 취소라 짧다. 첫 문장의 낱말이 이만큼이면 판단을 못 받아도 대화로 본다.
TALK_WORDS = 3
# API 서버는 명령을 해석할 때 AI를 5초, 화면의 결과를 3초까지, 용어의 번역을 8초까지 기다린다.
# 그보다 길게 둔다.
RESPONSE_SECONDS = 10

# "핑퐁 아니야"와 "핑퐁 치자"는 부르는 말이 아니다. 실제 녹음에서 나온 표기만 더한다.
# 일본어와 중국어는 인식 결과를 본 적이 없어 아직 부를 수 없다.
_CALLS = {
    "ko": r"(?<!\w)(?:핑\s*퐁|ping\s*pong)\s*아(?!\w)",
    "en": r"(?<!\w)hey[\s,]*ping[\s-]*pong(?!\w)",
}
_CALL = {lang: re.compile(call, re.IGNORECASE) for lang, call in _CALLS.items()}
# 부른 뒤의 쉼표나 마침표는 명령의 끝이 아니다. 거듭 부른 것도 한 번으로 본다.
_CALLING = {lang: re.compile(rf"(?:{call}|\W)*", re.IGNORECASE) for lang, call in _CALLS.items()}
# 말줄임표와 소수점, `D.Va`처럼 영문 이름에 든 점에서는 문장이 끝나지 않는다.
_SENTENCE_END = re.compile(r"[?!。？！]+|(?<!\.)\.(?![.\d])(?!(?<=[a-z]\.)[a-z])", re.IGNORECASE)

_NOT_FOUND = "COMMAND_NOT_FOUND"
_EXPIRED = "CONFIRM_EXPIRED"
_RESULT_UNKNOWN = "RESULT_UNKNOWN"
# 아래 둘은 워커 안에서만 쓴다.
_FAILED = "FAILED"
_DROPPED = "DROPPED"
_WAITING_STATES = frozenset({"clarifying", "needs_confirm"})
_STATES = _WAITING_STATES | {"done", "rejected", "cancelled", "failed"}

# API 서버가 읽을 말을 주지 않았거나 답하지 못했을 때 읽는다.
_MESSAGES = {
    _NOT_FOUND: {
        "ko": "명령을 알아듣지 못했어요. 다시 말해 주세요.",
        "en": "I didn't catch that command. Please try again.",
        "ja": "コマンドを聞き取れませんでした。もう一度お願いします。",
        "zh": "没有听懂指令，请再说一遍。",
    },
    _EXPIRED: {
        "ko": "확인 시간이 지났어요. 다시 불러 주세요.",
        "en": "That question has expired. Please call me again.",
        "ja": "確認の時間が過ぎました。もう一度呼んでください。",
        "zh": "确认时间已过，请重新呼叫。",
    },
    _RESULT_UNKNOWN: {
        "ko": "결과를 확인하지 못했어요. 설정을 확인해 주세요.",
        "en": "I couldn't confirm the result. Please check your settings.",
        "ja": "結果を確認できませんでした。設定を確認してください。",
        "zh": "无法确认结果，请检查设置。",
    },
    _FAILED: {
        "ko": "명령을 처리하지 못했어요. 잠시 뒤에 다시 시도해 주세요.",
        "en": "I couldn't process that command. Please try again later.",
        "ja": "コマンドを処理できませんでした。しばらくしてからもう一度お試しください。",
        "zh": "无法处理该指令，请稍后再试。",
    },
    _DROPPED: {
        "ko": "방금 한 말의 첫 문장은 팀에 통역되지 않았어요.",
        "en": "The first sentence you just said was not interpreted for your team.",
        "ja": "今の発言の最初の文は、チームに通訳されませんでした。",
        "zh": "您刚才说的第一句话没有翻译给队友。",
    },
}


@dataclass(frozen=True)
class Speech:
    """인식한 글을 나눈 것."""

    # 팀에 통역할 대화
    talk: str
    # API 서버로 보낼 글. 명령이 없으면 `None`이고, 부르기만 했으면 빈 글이다.
    command: str | None = None
    # 호출어가 있었는지. 없으면 답이 아닌 대화일 수 있다.
    called: bool = False


def split_call(text: str, lang: str) -> Speech | None:
    """호출어부터 그 문장의 끝까지를 명령으로, 앞뒤를 대화로 나눈다. 호출어가 없으면 `None`이다."""
    pattern = _CALL.get(lang)
    if not pattern or not (call := pattern.search(text)):
        return None
    talk, commands = [], []
    position = 0
    while call:
        talk.append(text[position : call.start()])
        start = _CALLING[lang].match(text, call.start()).end()
        position = _sentence_end(text, start)
        commands.append(pattern.sub(" ", text[start:position]))
        call = pattern.search(text, position)
    talk.append(text[position:])
    return Speech(_join(talk), _join(commands), called=True)


def split_answer(text: str) -> Speech:
    """답할 차례에는 호출어가 없어도 첫 문장이 답일 수 있다."""
    end = _sentence_end(text, 0)
    return Speech(_join([text[end:]]), text[:end].strip())


def _looks_like_talk(text: str) -> bool:
    return sum(bool(re.search(r"\w", word)) for word in text.split()) >= TALK_WORDS


def _sentence_end(text: str, start: int) -> int:
    end = _SENTENCE_END.search(text, start)
    return end.end() if end else len(text)


def _join(parts: Iterable[str]) -> str:
    """부호만 남은 조각은 버린다."""
    return " ".join(part.strip() for part in parts if re.search(r"\w", part))


@dataclass(frozen=True)
class Turn:
    """이 사람이 이때 시작한 말은 명령이나 답일 수 있다."""

    # 답을 기다리는 명령. 부르기만 했으면 `None`이다.
    command_id: str | None
    # `time.monotonic()` 기준
    opened_at: float
    until: float
    shortcut: bool = False


@dataclass(frozen=True)
class Reply:
    text: str
    lang: str


@dataclass(frozen=True)
class _Response:
    command_id: str | None
    state: str
    code: str | None
    reply: Reply | None


class VoiceCommands:
    """한 방의 명령을 맡는다. 오류를 밖으로 던지지 않는다. 던지면 워커가 방에서 나간다."""

    def __init__(
        self,
        session: aiohttp.ClientSession,
        api_base_url: str,
        token: str,
        say: Callable[[str, Reply], None],
    ) -> None:
        self._session = session
        self._url = api_base_url.rstrip("/") + "/internal/voice-commands"
        self._token = token
        # 요청한 참여자에게만 들려준다.
        self._say = say
        self._turns: dict[str, Turn] = {}
        # 끝났다는 알림이 질문보다 먼저 올 수 있어 지우지 않고 적어 둔다.
        self._ended: set[str] = set()

    def turn_at(self, participant_id: str, at: float) -> Turn | None:
        turn = self._turns.get(participant_id)
        if not turn or turn.command_id in self._ended or not turn.opened_at <= at < turn.until:
            return None
        return turn

    def take(self, participant_id: str, turn: Turn | None) -> None:
        """답으로 볼 말이 나왔으므로 그 뒤의 말은 대화로 본다."""
        if turn and self._turns.get(participant_id) is turn:
            del self._turns[participant_id]

    def put_back(self, participant_id: str, turn: Turn) -> None:
        """아무 말도 알아듣지 못했으면 계속 기다린다."""
        self._turns.setdefault(participant_id, turn)

    def called(self, participant_id: str, ended_at: float) -> None:
        """부르기만 했다. 이어서 할 말은 새 명령일 수 있어 앞 질문의 ID를 붙이지 않는다."""
        self._turns[participant_id] = Turn(None, ended_at, ended_at + CALL_SECONDS)

    def shortcut(self, participant_id: str, now: float, elapsed: float) -> bool:
        # 이전 질문이나 이미 열린 5초 대기를 덮어쓰거나 연장하지 않는다.
        if self.turn_at(participant_id, now):
            return False
        self._turns[participant_id] = Turn(None, now, now + CALL_SECONDS - elapsed, shortcut=True)
        return True

    def cancel_shortcut(self, participant_id: str) -> None:
        turn = self._turns.get(participant_id)
        if turn and turn.shortcut:
            self.forget(participant_id)

    def forget(self, participant_id: str) -> None:
        self._turns.pop(participant_id, None)

    def pending_ended(self, data: dict[str, object]) -> None:
        """화면에서 먼저 답했거나 시간이 지나 API 서버가 질문을 끝냈다."""
        try:
            command_id, participant_id = data["command_id"], data["participant_id"]
            if not isinstance(command_id, str) or not isinstance(participant_id, str):
                raise TypeError
            self._ended.add(command_id)
            if reply := _read_reply(data["reply"]):
                self._say(participant_id, reply)
        except (KeyError, TypeError, ValueError) as error:
            logger.warning("agent.pending_ended를 읽지 못했습니다: %s", type(error).__name__)

    async def send(
        self,
        room_id: str,
        utterance_id: str,
        speaker: Participant,
        speech: Speech,
        turn: Turn | None,
        is_here: Callable[[], bool],
        is_late: Callable[[], bool],
    ) -> bool:
        """명령을 보내고 답을 들려준다. 명령도 답도 아니어서 팀에 통역할 말이면 거짓이다.

        `is_late`는 응답을 기다리다 통역할지를 먼저 정했으면 참이다.
        """
        started = time.monotonic()
        asked = bool(turn and turn.command_id and not speech.called)
        if speech.called:
            # API 서버는 이 말을 앞 질문의 답으로 쓰거나, 질문을 끝내고 새 명령으로 처리한다.
            self.forget(speaker.participant_id)
        response = await self._request(
            {
                "event_id": f"e_{uuid.uuid4().hex}",
                # 호출어는 `text`에서 빠진다. ID까지 붙이면 새 명령인지 팀에 한 말인지 알 수 없다.
                "command_id": turn.command_id if turn and not speech.called else None,
                "room_id": room_id,
                "participant_id": speaker.participant_id,
                "lang": speaker.speak_lang,
                "text": speech.command,
            }
        )
        # 명령의 글과 읽어 줄 말은 남기지 않는다.
        logger.info(
            "음성 명령: utterance_id=%s state=%s code=%s duration_ms=%d",
            utterance_id,
            response.state,
            response.code,
            ms_since(started),
        )
        if not is_here():
            return True  # 그사이 나간 사람의 질문과 답은 버린다.
        if response.state in _WAITING_STATES:
            now = time.monotonic()
            # 응답을 기다리는 사이 “핑퐁아”라고 다시 불렀으면 다음 말은 새 명령이다.
            # API 서버는 `command_id`가 없어도 이 질문의 답인지 먼저 본다.
            recalled = self.turn_at(speaker.participant_id, now)
            if not recalled or recalled.command_id or recalled.opened_at < started:
                self._turns[speaker.participant_id] = Turn(
                    response.command_id, now, now + ANSWER_SECONDS
                )
        # “핑퐁아”만 부르고 한 말을 늦어서 통역하지 못했으면 알아듣지 못했다고 알린다.
        if response.code == _NOT_FOUND and not speech.called and (asked or not is_late()):
            return False
        if response.state in _WAITING_STATES and response.command_id in self._ended:
            return True  # 끝났다는 알림이 먼저 왔다. 이제 답할 수 없는 질문이므로 읽지 않는다.
        expired = asked and response.code == _EXPIRED
        if expired and _looks_like_talk(speech.command):
            return False  # 말하는 사이에 질문이 끝났다. 길면 답이 아니라 팀에 한 말로 본다.
        reply = response.reply or _message(speaker, response.code)
        unjudged = asked and (expired or response.command_id is None)
        talk = unjudged and _looks_like_talk(speech.command)
        if unjudged and not talk and not is_late():
            reply = Reply(f"{reply.text} {_message(speaker, _DROPPED).text}", reply.lang)
        if reply:
            self._say(speaker.participant_id, reply)
        return not talk

    def give_up(self, speaker: Participant, speech: Speech, turn: Turn) -> bool:
        """답인지 더 기다리지 않고 정한다. 팀에 통역할 말이면 참이다."""
        if not turn.command_id:
            return False  # 부른 뒤에 한 말은 길어도 명령일 수 있다.
        if _looks_like_talk(speech.command):
            return True
        # 급한 말이었으면 바로 다시 말할 수 있게 응답이 오기 전에 알린다.
        self._say(speaker.participant_id, _message(speaker, _DROPPED))
        return False

    async def _request(self, body: dict[str, str | None]) -> _Response:
        connected = False
        try:
            async with asyncio.timeout(RESPONSE_SECONDS):
                try:
                    return await self._post(body)
                except aiohttp.ClientConnectionError as error:
                    connected = not isinstance(error, aiohttp.ClientConnectorError)
                    # API 서버가 `event_id`로 중복을 거르므로 두 번 실행되지 않는다.
                    return await self._post(body)
        except Exception as error:  # noqa: BLE001 - 예외가 새면 워커가 방에서 나가 통역이 멈춘다.
            logger.warning("음성 명령의 결과를 받지 못했습니다: %s", type(error).__name__)
            # 한 번도 연결하지 못했을 때만 실행되지 않은 것이 확실하다.
            unsent = not connected and isinstance(error, aiohttp.ClientConnectorError)
            return _Response(None, "failed", _FAILED if unsent else _RESULT_UNKNOWN, None)

    async def _post(self, body: dict[str, str | None]) -> _Response:
        async with self._session.post(
            self._url,
            json=body,
            headers={"Authorization": "Bearer " + self._token},
            allow_redirects=False,
        ) as response:
            if response.status != 200:
                logger.warning("음성 명령을 처리하지 못했습니다: status=%d", response.status)
                return _Response(None, "failed", _FAILED, None)
            return _read_response(await response.json())


def _message(speaker: Participant, code: str | None) -> Reply | None:
    if not (messages := _MESSAGES.get(code)):
        return None
    lang = speaker.listen_lang if speaker.listen_lang in messages else "en"
    return Reply(messages[lang], lang)


def _read_response(body: dict[str, object]) -> _Response:
    command_id, state, code = body["command_id"], body["state"], body["code"]
    if not isinstance(command_id, str) or state not in _STATES or not isinstance(code, str | None):
        raise ValueError("음성 명령의 응답 형식이 다릅니다.")
    return _Response(command_id, state, code, _read_reply(body["reply"]))


def _read_reply(value: object) -> Reply | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError("읽어 줄 말의 형식이 다릅니다.")
    text, lang = value["text"], value["lang"]
    if not isinstance(text, str) or lang not in _MESSAGES[_FAILED]:
        raise ValueError("읽어 줄 말의 형식이 다릅니다.")
    return Reply(text, lang) if text.strip() else None
