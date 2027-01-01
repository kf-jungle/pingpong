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
    mix.started = 0
    mix.since = game.monotonic()
    mix.waiting = None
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
    mix.active.set_result(("늦은 지시", np.ones(STEP)))
    mix.push(source, lambda: 2.1)
    assert not len(mix.tts)
    mix.emit.assert_called_with(dict(kind="skip", code="LATE"))


def test_voice_normalization() -> None:
    for invalid in [np.zeros(1), np.array([np.nan]), np.array([])]:
        with pytest.raises(ValueError):
            normalize(24000, invalid)
    audio = normalize(24000, np.sin(np.arange(24000) / 8))
    assert audio.dtype == np.float32 and len(audio) > 47000 and abs(audio).max() < 0.6
