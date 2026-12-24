import pytest

from interpretation.config import load_settings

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
