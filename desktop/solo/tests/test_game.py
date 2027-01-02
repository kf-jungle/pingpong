import struct
import subprocess
import sys
from concurrent.futures import Future
from pathlib import Path
from unittest.mock import Mock

import numpy as np
import pytest

import game
from assets import ROOT
from game_audio import STEP, N, Sound
from game_mix import QUIET, GameMix, Split
from game_tts import normalize
from interpret import Skip
from receive_queue import ReceiveQueue


def test_devices_and_consent(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    names = [
        "CABLE Output (VB-Audio Virtual Cable)",
        "CABLE Input (VB-Audio Virtual Cable)",
        "Headset",
        "Mic",
        "BlackHole 2ch",
        "Stereo Mix",
        "CABLE Output (VB-Audio Virtual Cable)",
        "CABLE-A Output (VB-Audio Cable A)",
        "CABLE-A Out (VB-Audio Virtual Cable)",
        "CABLE Output (VB-Audio Cable A)",
        "CABLE-B Output (VB-Audio Cable B)",
        "CABLE-C Out (VB-Audio Cable C)",
        "CABLE-D Output (VB-Audio Cable D)",
    ]
    rows = [
        dict(
            index=i,
            name=name,
            hostapi=1 if i == 4 else 2 if i == 6 else 0,
            max_input_channels=2,
            max_output_channels=2 if i in (1, 2, 4) else 0,
        )
        for i, name in enumerate(names)
    ]
    monkeypatch.setattr(
        game.sd,
        "query_hostapis",
        lambda: [dict(name=api) for api in ("Windows WASAPI", "Core Audio", "MME")],
    )
    monkeypatch.setattr(game.sd, "query_devices", lambda: rows)
    dev = game.devices()
    assert [d["index"] for d in dev["inputs"]] == [0, 4, 10, 11, 12]
    assert [d["index"] for d in dev["outputs"]] == [2]
    cfg = dict(consent=True, input=dev["inputs"][0], output=dev["outputs"][0])
    game.validate(cfg, dev)
    audio = tmp_path / "sample.wav"
    audio.touch()
    game.validate({**cfg, "path": str(audio), "input": None}, dev)
    for changes in [
        dict(consent=False),
        dict(input=dict(index=7, name=names[7])),
        dict(preset="discord", path=str(audio), input=None),
        dict(input=None),
        dict(input=dict(index=0, name="Mic")),
        dict(output=cfg["input"]),
        dict(path=str(audio)),
    ]:
        with pytest.raises(ValueError):
            game.validate(cfg | changes, dev)


@pytest.fixture()
def device(request: pytest.FixtureRequest) -> Sound:
    library = {"win32": "fast-win/fast.dll", "darwin": "fast-mac/fast.dylib"}.get(sys.platform)
    if not library or not (ROOT.parent / "build" / library).is_file():
        pytest.skip("기기 콜백 시험 전 node solo/voice-build.cjs를 실행하세요.")
    engine = Sound(ROOT, False, 1.0)
    request.addfinalizer(engine.close)
    return engine


def render(device: Sound, source: np.ndarray, status: int = 0) -> np.ndarray:
    assert source.shape == (N, 2) and source.dtype == np.float32 and source.flags.c_contiguous
    dest = np.full_like(source, np.nan)
    result = device.callback(source.ctypes.data, dest.ctypes.data, N, None, status, device.ctx)
    assert result == 0
    assert np.isfinite(dest).all()
    return dest


def test_exact_delay_stereo_and_analysis_order(device: Sound) -> None:
    rng = np.random.default_rng(42)
    frames = rng.uniform(-0.15, 0.15, (25, N, 2)).astype("f")
    captured = np.empty((N, 2), "f")
    for i, source in enumerate(frames):
        out = render(device, source)
        assert device.read(captured) and np.array_equal(captured, source)
        assert not device.read(captured)
        if i < 2:
            assert not out.any()
        else:
            assert np.allclose(
                out[:, 0] - out[:, 1], frames[i - 2, :, 0] - frames[i - 2, :, 1], atol=1e-6
            )
    assert device.count == 25 and device.gaps == 0 and not device.failed
    assert 2 * N == 384


def test_voice_mix_does_not_change_stereo_or_block(device: Sound) -> None:
    data = np.full((N, 2), 0.12, "f")
    device.enqueue(data)
    out = render(device, np.zeros_like(data), 8)
    assert np.array_equal(out, data) and not device.queued and device.gaps == 1
    assert not render(device, np.zeros_like(data)).any()


@pytest.mark.parametrize("direct", [True, False])
def test_mute_source_only(device: Sound, direct: bool) -> None:
    muted = Sound(ROOT, False, 0.0)
    try:
        if direct:
            muted.direct()
        source = np.full((N, 2), 0.24, "f")
        speech = np.full_like(source, 0.13)
        captured = np.empty_like(source)
        for i in range(6):
            if i == 3:
                muted.enqueue(speech)
            out = render(muted, source)
            assert muted.read(captured) and np.array_equal(captured, source)
            assert np.array_equal(out, speech) if i == 3 else not out.any()
    finally:
        muted.close()
    if direct:
        device.direct()
        assert np.array_equal(render(device, source), source)


def test_discord_skips_separation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("game_mix.Interpreter", Mock())
    monkeypatch.setattr("game_mix.Segments", Mock())
    monkeypatch.setattr("game_mix.StreamingDPDF", Mock(side_effect=AssertionError))
    monkeypatch.setattr("game_mix.StreamingBandit", Mock(side_effect=AssertionError))
    mix = GameMix(ROOT, "discord", "en", Mock())
    try:
        mix.segments.push.return_value = []
        data = QUIET + [0.2, 0.6]
        mix.push(data, lambda: 0.01)
        raw, mono = mix.segments.push.call_args.args
        assert raw is data and np.allclose(mono, 0.4)
    finally:
        mix.close()


def test_invalid_input_stops_in_silence(device: Sound) -> None:
    source = np.full((N, 2), np.nan, "f")
    dest = source.copy()
    assert device.callback(source.ctypes.data, dest.ctypes.data, N, None, 0, device.ctx) == 2
    assert not dest.any() and device.failed


def test_callback_overflow_bounded(device: Sound) -> None:
    source = np.zeros((N, 2), "f")
    for _ in range(256):
        render(device, source)
    out = np.ones_like(source)
    assert device.callback(source.ctypes.data, out.ctypes.data, N, None, 0, device.ctx) == 2
    assert not out.any() and device.failed


def test_wav_and_live_output_match(device: Sound) -> None:
    file = Sound(ROOT, True, 1.0)
    try:
        rng = np.random.default_rng(321)
        for frame in rng.uniform(-0.3, 0.3, (20, N, 2)).astype("f"):
            file.feed(frame)
            assert np.allclose(render(file, np.zeros_like(frame)), render(device, frame))
        out = np.ones((N, 2), "f")
        assert file.callback(None, out.ctypes.data, N, None, 0, file.ctx) == 2
        assert not out.any() and file.failed
    finally:
        file.close()


def test_alignment_and_bad_output() -> None:
    model = Mock(size=STEP, tail=1)
    model.process.side_effect = [None, np.ones(STEP), np.full(STEP, np.nan)]
    split = Split(model)
    assert not split.push(QUIET + 0.5)
    original, speech = split.push(QUIET)[0]
    assert np.all(original == 0.5) and np.all(speech == 1)
    with pytest.raises(ValueError, match="OUTPUT"):
        split.push(QUIET)
    with pytest.raises(ValueError, match="INPUT"):
        split.push(QUIET[:1])


def test_bandit_batch_keeps_frame_order() -> None:
    model = Mock(size=STEP * 8, tail=0)
    model.process.side_effect = lambda x: x
    split = Split(model)
    for i in range(7):
        assert not split.push(QUIET + i)
    batch = split.push(QUIET + 7)
    for i, (raw, voice) in enumerate(batch):
        assert np.all(raw == i) and np.all(voice == i)


def test_mix_without_blocking_translation_and_late_discard() -> None:
    mix = GameMix.__new__(GameMix)
    source = QUIET + [0.55, 0.25]
    mix.split = Mock()
    mix.split.push.return_value = [(source, np.full(STEP, 0.3))]
    mix.segments = Mock()
    mix.segments.push.return_value = []
    mix.emit = Mock()
    mix.active = Future()
    mix.queue = ReceiveQueue(3)
    mix.queue.reserve((0, source))
    mix.since = game.monotonic()
    mix.queued = False
    mix.tts = np.empty(0, "f")
    mix.push(source, lambda: 0.3)
    assert not len(mix.tts) and not mix.emit.called
    mix.active.set_result(("테스트", np.full(60, 0.12)))
    mix.push(source, lambda: 0.5)
    assert len(mix.tts) == 60
    mix.emit.assert_called_with(dict(kind="caption", text="테스트", lag=500))
    mix.tts = np.empty(0, "f")
    mix.active = Future()
    mix.queue.reserve((0, source))
    mix.active.set_result(("늦은 지시", np.ones(STEP)))
    mix.push(source, lambda: 2.1)
    assert not len(mix.tts)
    mix.emit.assert_called_with(dict(kind="skip", code="LATE"))


@pytest.fixture
def queued_mix(monkeypatch: pytest.MonkeyPatch) -> GameMix:
    """발화 경계와 추론 완료 시점만 직접 제어한다."""
    monkeypatch.setattr("game_mix.Interpreter", Mock())
    monkeypatch.setattr("game_mix.Segments", Mock())
    monkeypatch.setattr("game_mix.ThreadPoolExecutor", Mock())
    mix = GameMix(ROOT, "discord", "en", Mock())
    mix.pool.submit.side_effect = lambda *_: Future()
    return mix


@pytest.mark.parametrize(("count", "expected"), [(3, [1, 2, 3]), (4, [1, 3, 4])])
def test_burst_preserves_active_and_two_latest(
    queued_mix: GameMix, count: int, expected: list[int]
) -> None:
    """한 번에 여러 발화가 와도 첫 추론을 보존하고 초과한 대기 건만 버린다."""
    mix = queued_mix
    mix.segments.push.return_value = [(0.1, np.array([i])) for i in range(1, count + 1)]
    mix.push(QUIET, lambda: 0.3)
    assert mix.busy
    assert mix.emit.call_count == count - 3
    if count > 3:
        mix.emit.assert_called_once_with(dict(kind="skip", code="LATE"))
    for i in expected:
        assert mix.pool.submit.call_args.args[1].item() == i
        mix.active.set_result((str(i), np.empty(0, "f")))
        mix.poll(0.5)
        mix.emit.assert_called_with(dict(kind="caption", text=str(i), lag=400))
    mix.poll(0.6)
    assert not mix.busy and mix.emit.call_count == count


def test_skip_and_expired_waiting_do_not_block_next(queued_mix: GameMix) -> None:
    """번역이 실패하고 다음 발화도 2초가 지났으면 마지막 차례를 바로 처리한다."""
    mix = queued_mix
    mix.segments.push.return_value = [(end, np.ones(STEP)) for end in (0, 0.5, 1)]
    mix.push(QUIET, lambda: 1.1)
    mix.active.set_exception(Skip("TRANSLATION"))
    mix.poll(2.5)
    assert [call.args[0] for call in mix.emit.call_args_list] == [
        dict(kind="skip", code="TRANSLATION"),
        dict(kind="skip", code="LATE"),
    ]
    mix.active.set_result(("다음", np.ones(STEP)))
    mix.poll(2.6)
    mix.emit.assert_called_with(dict(kind="caption", text="다음", lag=1600))
    assert len(mix.tts) == STEP


def test_close_discards_pending_and_undelivered_audio(queued_mix: GameMix) -> None:
    """출력 중 새 결과가 와도 겹치지 않고 중지하면 대기와 남은 소리를 폐기한다."""
    mix = queued_mix
    mix.segments.push.return_value = [(0, np.ones(STEP))] * 3
    mix.push(QUIET, lambda: 0.2)
    mix.active.set_result(("첫째", np.ones(STEP)))
    mix.poll(0.3)
    mix.active.set_result(("둘째", np.ones(STEP)))
    mix.poll(0.4)
    assert mix.emit.call_count == 1
    mix.tts = np.empty(0, "f")
    mix.queued = True
    mix.poll(0.5)
    assert mix.emit.call_count == 1
    mix.queued = False
    mix.poll(0.6)
    assert mix.emit.call_count == 2 and len(mix.tts)
    late = mix.active
    mix.segments.push.return_value = [(0.6, np.ones(STEP))] * 2
    mix.push(QUIET, lambda: 0.7)
    assert len(mix.queue) == 3
    mix.close()
    late.set_result(("셋째", np.ones(STEP)))
    mix.poll(0.8)
    assert not mix.busy and mix.emit.call_count == 2
    mix.pool.shutdown.assert_called_once_with(wait=False, cancel_futures=True)


def test_mac_voice_returns_one_buffer_per_line() -> None:
    """기기 음성을 재생하지 않고 준비 문장과 다음 문장의 합성 완료를 확인한다."""
    helper = ROOT.parent / "build" / "game-speech"
    if sys.platform != "darwin" or not helper.is_file():
        pytest.skip("Mac에서 node solo/voice-build.cjs를 실행한 뒤 검사합니다.")
    result = subprocess.run(
        [helper],
        input="확인\n다음 문장입니다.\n".encode(),
        stdout=subprocess.PIPE,
        timeout=8,
        check=True,
    )
    offset = 0
    for _ in range(2):
        rate, size = struct.unpack_from("<II", result.stdout, offset)
        offset += 8
        assert 0 < size < 9_000_000 and size % 4 == 0
        samples = np.frombuffer(result.stdout, dtype="<f4", count=size // 4, offset=offset)
        assert len(normalize(rate, samples)) > 0
        offset += size
    assert offset == len(result.stdout)


def test_voice_normalization() -> None:
    for invalid in [np.zeros(1), np.array([np.nan]), np.array([])]:
        with pytest.raises(ValueError):
            normalize(24000, invalid)
    audio = normalize(24000, np.sin(np.arange(24000) / 8))
    assert audio.dtype == np.float32 and len(audio) > 47000 and abs(audio).max() < 0.6


@pytest.mark.parametrize("device_only", [False, True])
def test_waiting_skip_keeps_playing_caption(queued_mix: GameMix, device_only: bool) -> None:
    mix = queued_mix
    # 첫 합성음이 처리기나 장치에 남아 있을 때 대기 한도를 넘긴다.
    mix.segments.push.return_value = [(end, np.ones(STEP)) for end in (0, 0.1, 0.2)]
    mix.push(QUIET, lambda: 0.3)
    mix.active.set_result(("첫째", np.ones(STEP)))
    mix.poll(0.4)
    if device_only:
        mix.tts = np.empty(0, "f")
        mix.queued = True
    mix.segments.push.return_value = [(0.5, np.ones(STEP))] * 2
    mix.push(QUIET, lambda: 0.6)
    mix.emit.assert_called_with(dict(kind="skip", code="LATE", keepCaption=True))
    mix.tts = np.empty(0, "f")
    mix.queued = False
    mix.active.set_exception(Skip("TRANSLATION"))
    mix.poll(0.7)
    mix.emit.assert_called_with(dict(kind="skip", code="TRANSLATION"))
