import io
import json
from concurrent.futures import Future
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest

import receiver
from assets import LIVE, ROOT, valid, verify
from interpret import FRAME, RATE, Interpreter, Skip, Translation
from receiver import LiveQueue, receive


def fake_recognizer(text: str) -> Interpreter:
    engine = Interpreter.__new__(Interpreter)
    engine.source = "en"
    engine.target = "ko"
    engine.recognize = Mock(return_value=text)
    engine.model_translate = Mock(return_value="도착했어요")
    return engine


def test_languages() -> None:
    """모델 초기화 전에 같은 언어와 지원하지 않는 언어 조합을 거부한다."""
    for source, target in (("en", "en"), ("en", "fr"), ("", "ko")):
        with pytest.raises(ValueError, match="LANGUAGE"):
            Interpreter(ROOT, source, target)


def test_hash(tmp_path: Path) -> None:
    """모델이 없거나 다른 파일로 바뀌었을 때 시작할 수 없다."""
    unknown = tmp_path / "model"
    digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    assert not valid(unknown, digest)
    unknown.write_bytes(b"abc")
    verify(tmp_path, {"model": ("", digest)})
    unknown.write_bytes(b"abcd")
    with pytest.raises(ValueError, match="model"):
        verify(tmp_path, {"model": ("", digest)})


def test_unusable_signal() -> None:
    """끝이 없거나 무음 또는 비정상인 신호를 추론에 넣지 않는다."""
    engine = fake_recognizer("Don't shoot")
    for x in (
        np.ones(16),
        np.zeros(RATE),
        np.full(RATE, np.nan),
        np.ones(11 * RATE),
        np.ones((RATE, 2)),
    ):
        with pytest.raises(Skip, match="UNCLEAR"):
            engine.translate(x)
    engine.recognize.assert_not_called()


@pytest.mark.parametrize(
    ("text", "alternate"),
    [
        ("Stop moving.", "Start moving."),
        ("Don't shoot.", "Shoot."),
        ("Turn right.", "Turn left."),
        ("Open the door.", "Close the door."),
        ("Get in the car.", "Get out of the car."),
        ("Two enemies outside.", "Three enemies outside."),
        ("Someone ahead.", "Someone behind us."),
        ("Run into the green house.", "Run into the red house."),
        ("Someone inside.", "Someone outside."),
        ("Throw a grenade.", "Throw a smoke grenade."),
    ],
)
def test_unstable(text: str, alternate: str) -> None:
    """짧은 입력을 두 번 다르게 인식해 지시가 뒤집히면 보류한다."""
    engine = fake_recognizer(text)
    engine.recognize.side_effect = [text, alternate]
    with pytest.raises(Skip, match="UNCERTAIN"):
        engine.translate(np.ones(RATE))
    engine.model_translate.assert_not_called()


def test_recovery() -> None:
    """오류 종류를 구별하고 다음 발화부터 복구한다."""
    engine = fake_recognizer("We arrived.")
    x = np.ones(RATE)
    engine.recognize.side_effect = ValueError("invalid")
    with pytest.raises(Skip, match="ASR"):
        engine.translate(x)
    engine.recognize.side_effect = None
    engine.model_translate.side_effect = RuntimeError("invalid")
    with pytest.raises(Skip, match="TRANSLATION"):
        engine.translate(x)
    engine.model_translate.side_effect = None
    assert engine.translate(x).text == "도착했어요"
    engine.recognize.return_value = "Hold fire."
    assert engine.translate(x).text == "사격 중지"
    engine.model_translate.assert_called_with("We arrived.")


def test_slow_inference() -> None:
    """두 초가 지난 결과는 보내지 않는다. 다음 발화는 새로 시작하지 않고 처리한다."""
    pool = Mock()
    slow, fresh = Future(), Future()
    pool.submit.side_effect = [slow, fresh]
    events = []
    queue = LiveQueue(Mock(), events.append, pool)
    audio = np.ones(FRAME, "f")
    queue.submit(audio, RATE)
    queue.submit(audio, RATE * 2)
    queue.submit(audio, RATE * 3)
    assert events == [{"kind": "skip", "code": "LATE"}]
    slow.set_result({"kind": "caption", "text": "기한을 넘긴 발화"})
    assert queue.advance(RATE * 3 + FRAME)
    assert pool.submit.call_args.args[-1] == 3 * RATE
    fresh.set_result({"kind": "caption", "text": "새 발화"})
    assert queue.advance(RATE * 3 + FRAME * 2)
    assert events == [
        {"kind": "skip", "code": "LATE"},
        {"kind": "skip", "code": "LATE"},
        {"kind": "caption", "text": "새 발화"},
    ]
    assert queue.current is None and queue.waiting is None


def test_stalled_inference() -> None:
    """모델이 멈추면 소리가 계속 들어와도 수신 전체를 중지한다."""
    pool = Mock()
    pool.submit.return_value = Future()
    queue = LiveQueue(Mock(), Mock(), pool)
    queue.submit(np.ones(FRAME, "f"), RATE)
    assert queue.advance(3 * RATE)
    assert not queue.advance(5 * RATE + FRAME)


def test_alternatives() -> None:
    """다른 동작은 합치지 않고 같은 방향과 부정이 확인된 완전한 지시만 우선한다."""
    engine = fake_recognizer("unused")
    engine.recognize.side_effect = ["Don't shoot.", "Don't jump."]
    x = np.ones(RATE)
    with pytest.raises(Skip, match="UNCERTAIN"):
        engine.translate(x)
    engine.recognize.side_effect = ["Don't you.", "Don't shoot."]
    assert engine.translate(x).text == "쏘지 마세요"
    engine.source = "zh"
    engine.recognize.side_effect = ["别开腔。", "别开腔。", "别开枪。"]
    assert engine.translate(x).text == "쏘지 마세요"
    engine.recognize.side_effect = ["别开腔。", "别开腔。", "开枪。"]
    with pytest.raises(Skip, match="UNCERTAIN"):
        engine.translate(x)


def test_pipe(monkeypatch: pytest.MonkeyPatch) -> None:
    """수신 간격과 종료 처리를 검사한다. 오류나 원문은 파이프에 싣지 않는다."""
    vad = Mock()
    vad.is_speech_detected.side_effect = [True, False, False]
    vad.empty.side_effect = [False, True, False, True, True]
    vad.front = SimpleNamespace(samples=[0.01] * FRAME, start=FRAME)
    engine = Mock()
    engine.translate.side_effect = [Skip("ASR"), Translation("이동하세요", 8, 1)]
    monkeypatch.setattr(receiver, "verify", Mock())
    monkeypatch.setattr(receiver, "detector", Mock(return_value=vad))
    monkeypatch.setattr(receiver, "Interpreter", Mock(return_value=engine))
    events = []
    receive(ROOT, "en", "ko", io.BytesIO(bytes(FRAME * 2 * 3 + 5)), events.append)
    assert events == [
        {"kind": "ready"},
        {"kind": "progress", "samples": FRAME, "active": True},
        {"kind": "skip", "code": "ASR"},
        {"kind": "progress", "samples": 2 * FRAME, "active": False},
        {
            "kind": "caption",
            "text": "이동하세요",
            "end_sample": 2 * FRAME,
            "asr_ms": 8,
            "translation_ms": 1,
        },
    ]
    assert vad.accept_waveform.call_count == 3
    vad.flush.assert_not_called()


def test_protocol(capsys: pytest.CaptureFixture[str]) -> None:
    """시스템 문자 인코딩에 관계없이 한 줄에 한 이벤트만 보낸다."""
    event = {"kind": "caption", "text": "한 줄\n두 줄"}
    receiver.emit(event)
    output = capsys.readouterr()
    assert output.err == ""
    assert output.out.isascii() and len(output.out.splitlines()) == 1
    assert json.loads(output.out) == event


def test_onset(monkeypatch: pytest.MonkeyPatch) -> None:
    """시작 자음을 복원할 때 앞 발화를 중복시키거나 끝 시점을 늦추지 않는다."""
    vad = Mock()
    vad.is_speech_detected.side_effect = [False] * 7 + [True, False]
    vad.empty.side_effect = [True] * 8 + [False, True]
    vad.front = SimpleNamespace(samples=[0.25] * FRAME, start=6 * FRAME)
    engine = Mock()
    engine.translate.return_value = Translation("계세요", 1, 0)
    monkeypatch.setattr(receiver, "verify", Mock())
    monkeypatch.setattr(receiver, "detector", Mock(return_value=vad))
    monkeypatch.setattr(receiver, "Interpreter", Mock(return_value=engine))
    events = []
    pcm = np.repeat(np.arange(9, dtype="<i2"), FRAME).tobytes()
    receive(ROOT, "en", "ko", io.BytesIO(pcm), events.append)
    actual = engine.translate.call_args.args[0]
    assert len(actual) == 5 * FRAME
    assert actual[0] == 2 / 32768 and actual[-1] == 0.25
    assert events[-1]["end_sample"] == 7 * FRAME


@pytest.mark.models
def test_real_silence() -> None:
    """실제 모델을 예열하고 무음 2초에 발화와 합성이 생기지 않는지 확인한다."""
    verify(ROOT, LIVE)
    events = []
    receive(ROOT, "zh", "ko", io.BytesIO(bytes(4 * RATE)), events.append)
    assert events[0] == {"kind": "ready"}
    assert [x["samples"] for x in events[1:]] == list(range(FRAME * 8, 2 * RATE, FRAME * 8))
    assert all(x["kind"] == "progress" and not x["active"] for x in events[1:])


def test_auto_languages() -> None:
    """발화마다 번역 출발어를 바꾸고 한국어는 그대로 전달한다."""
    engine = Interpreter.__new__(Interpreter)
    engine.source, engine.target = "auto", "ko"
    engine.asr, engine.mt, engine.tokenizer = Mock(), Mock(), Mock()
    result = engine.asr.create_stream.return_value.result
    result.event = "<|Speech|>"
    engine.tokenizer.encode.return_value = ["test"]
    engine.mt.translate_batch.return_value = [SimpleNamespace(hypotheses=[["__ko__", "ok"]])]
    engine.tokenizer.decode.return_value = "도착했어요"
    audio = np.ones(RATE, dtype=np.float32)
    for lang, text in (("ja", "到着しました"), ("en", "We arrived"), ("zh", "到了")):
        result.lang, result.text = f"<|{lang}|>", text
        assert engine.translate(audio).text == "도착했어요"
        assert engine.mt.translate_batch.call_args.args[0][0][0] == f"__{lang}__"
    result.lang, result.text = "<|ko|>", "도착했어요"
    assert engine.translate(audio).translation_ms == 0
    result.lang, result.text = "<|ja|>", "打た な いで ください。"
    assert engine.translate(audio).text == "쏘지 마세요"
    for result.lang in ("<|yue|>", "<|zh|>"):
        with pytest.raises(Skip):
            engine.translate(audio)
    assert engine.mt.translate_batch.call_count == 3


def test_auto_language_disagreement() -> None:
    """같은 한자를 다른 언어로 재인식하면 번역을 보류한다."""
    engine = fake_recognizer("unused")
    engine.source = "auto"
    engine.listen = Mock(side_effect=[("撤退", "ja"), ("撤退", "zh")])
    with pytest.raises(Skip, match="UNCERTAIN"):
        engine.translate(np.ones(RATE, dtype=np.float32))
