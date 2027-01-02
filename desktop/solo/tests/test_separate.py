from pathlib import Path
from unittest.mock import Mock

import numpy as np
import pytest

import preview
from assets import LAB, ROOT, verify
from separate import Bandit, StreamingDPDF, blocks, combine, separate, simulate


def test_empty_or_invalid() -> None:
    """깨진 PCM과 등록하지 않은 모델은 세션을 만들기 전에 막는다."""
    for x in (np.zeros(0), np.ones((8, 2)), np.array([np.nan]), np.array([np.inf])):
        with pytest.raises(ValueError, match="INPUT"):
            separate(ROOT, x, "precise")
    with pytest.raises(ValueError, match="PRESET"):
        separate(ROOT, np.ones(10), "other")


def test_padding() -> None:
    """마지막 블록까지 순서를 유지하며 채워 넣고 모델 지연만큼 비운다."""
    x = np.arange(17, dtype="f")
    padded = np.vstack(list(blocks(x, 8, 2)))
    assert padded.shape == (5, 8)
    np.testing.assert_array_equal(padded.ravel()[: len(x)], x)
    assert not np.any(padded.ravel()[len(x) :])


@pytest.mark.parametrize("size", [1, 777, 48000, 48001, 262144 + 97])
def test_reconstruction(size: int) -> None:
    """역변환과 교차 합성이 홀수 길이와 블록 경계에서 파형을 보존한다."""
    x = np.random.default_rng(2).normal(size=size).astype("f") * 0.1
    bandit = Bandit.__new__(Bandit)
    bandit.model = Mock()
    bandit.model.run.side_effect = lambda _, data: [data["spec"].transpose(0, 2, 1, 3)]
    for short in (True, False):
        np.testing.assert_allclose(bandit.offline(x, short=short), x, atol=2e-6)
    np.testing.assert_allclose(combine(x, x, x), x, atol=2e-6)
    np.testing.assert_allclose(combine(x, x * 0, x * 0), x * 0, atol=2e-6)


def test_simulation() -> None:
    """처음 한 블록과 모델 내부 지연 5개를 모두 기다리고 원래 길이로 자른다."""
    x = np.arange(1103, dtype="f")
    model = Mock(size=480, tail=5)
    model.process.side_effect = [None] * 5 + list(blocks(x, 480, 0))
    result, times = simulate(x, model)
    np.testing.assert_array_equal(result, x)
    assert times.shape == (3,) and np.all(times >= 59.99)
    model.process.side_effect = [np.ones(240)]
    with pytest.raises(ValueError, match="ALIGNMENT"):
        simulate(x, model)


def test_preview_end(monkeypatch: pytest.MonkeyPatch) -> None:
    """끝에 걸친 자막을 마지막 재생 시각까지 당겨 재생 기회를 보장한다."""

    def feed(*args: object) -> None:
        send = args[-1]
        assert callable(send)
        send({"kind": "skip", "code": "ASR"})
        send({"kind": "caption", "end_sample": 17500, "text": "도착했어요"})

    monkeypatch.setattr(preview, "receive", feed)
    lines, skips = preview.captions(Path("."), np.zeros(48000, "f"), "en", "ko")
    assert lines == [{"end_ms": 1000, "text": "도착했어요"}] and skips == 1


@pytest.mark.models
@pytest.mark.parametrize("preset", ["bandit40", "bandit80", "bandit", "precise", "dpdf"])
def test_models(preset: str) -> None:
    """실제 분리기로 스테레오 합산, 순서, 지연 하한과 유효 수치를 검사한다."""
    verify(ROOT, LAB)
    t = np.arange(16667, dtype="f") / 48000
    original = np.stack([0.1 * np.sin(2 * np.pi * 440 * t), 0.15 * np.sin(2 * np.pi * 720 * t)])
    mid = original.mean(axis=0)
    speech, report = separate(ROOT, mid, preset)
    assert speech.shape == mid.shape
    assert np.isfinite(speech).all()
    rest = original - speech
    np.testing.assert_allclose(rest + speech, original, atol=1e-6)
    np.testing.assert_allclose(rest[0] - rest[1], original[0] - original[1], atol=1e-6)
    if preset in ("bandit", "precise"):
        assert report == {}
    else:
        minimum = {"bandit40": 40, "bandit80": 80, "dpdf": (StreamingDPDF.tail + 1) * 10}[preset]
        assert report["p95_ms"] >= report["p50_ms"] >= minimum
