import pytest

from interpretation.config import SttConfig, TranslationConfig, load_settings

ENV = {
    "LIVEKIT_URL": "ws://localhost:7880",
    "LIVEKIT_API_KEY": "devkey",
    "LIVEKIT_API_SECRET": "secret",
    "REDIS_URL": "redis://localhost:6379",
    "API_BASE_URL": "http://localhost:8080",
}


def test_필요한_값이_모두_있으면_설정을_읽는다() -> None:
    assert load_settings(ENV).livekit_url == "ws://localhost:7880"


def test_빠진_값이_있으면_이름을_모두_알려준다() -> None:
    env = {k: v for k, v in ENV.items() if k not in ("REDIS_URL", "API_BASE_URL")}

    with pytest.raises(RuntimeError, match="REDIS_URL, API_BASE_URL"):
        load_settings(env)


def test_STT_설정이_없으면_가짜_응답과_1초로_시작한다() -> None:
    stt = load_settings(ENV).stt

    assert (stt.provider, stt.timeout_ms, stt.send_terms) == ("fake", 1000, False)


def test_STT_설정을_환경_변수로_바꾼다() -> None:
    env = {
        **ENV,
        "STT_PROVIDER": "vllm",
        "STT_URL": "http://gpu:8000/v1",
        "STT_MODEL": "m",
        "STT_TIMEOUT_MS": "1500",
        "STT_SEND_TERMS": "true",
    }

    assert load_settings(env).stt == SttConfig("vllm", "http://gpu:8000/v1", "m", 1500, True)


def test_모델_서버를_쓰는데_주소가_없으면_이름을_알려준다() -> None:
    with pytest.raises(RuntimeError, match="STT_URL"):
        load_settings({**ENV, "STT_PROVIDER": "vllm"})


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("STT_PROVIDER", "vlm"),
        ("STT_TIMEOUT_MS", "1초"),
        ("STT_TIMEOUT_MS", "0"),
        ("STT_SEND_TERMS", "1"),
    ],
)
def test_잘못된_STT_설정은_이름을_알리고_멈춘다(name: str, value: str) -> None:
    with pytest.raises(RuntimeError, match=name):
        load_settings({**ENV, name: value})


def test_번역_설정도_환경_변수로_바꾼다() -> None:
    env = {**ENV, "TRANSLATION_PROVIDER": "vllm", "TRANSLATION_URL": "http://gpu:8001/v1"}

    settings = load_settings(env)

    assert load_settings(ENV).translation == TranslationConfig()
    assert settings.translation == TranslationConfig("vllm", "http://gpu:8001/v1")
    assert settings.stt.provider == "fake"


def test_두_서버의_주소가_모두_없으면_이름을_모두_알려준다() -> None:
    env = {**ENV, "STT_PROVIDER": "vllm", "TRANSLATION_PROVIDER": "vllm"}

    with pytest.raises(RuntimeError, match="STT_URL, TRANSLATION_URL"):
        load_settings(env)


@pytest.mark.parametrize(("value", "expected"), [("", 200), ("120", 120), ("60000", 60000)])
def test_재생_시작_버퍼는_선택_값이고_비어_있으면_기본값을_쓴다(value: str, expected: int) -> None:
    assert load_settings({**ENV, "TTS_START_BUFFER_MS": value}).tts_start_buffer_ms == expected
