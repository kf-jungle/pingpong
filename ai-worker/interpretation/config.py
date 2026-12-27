"""워커가 쓰는 환경 변수를 한곳에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass


def voice_clone_token(env: Mapping[str, str] = os.environ) -> str:
    """설정하지 않은 환경은 기존 기본음 경로만 쓴다."""
    return env.get("VOICE_CLONE_WORKER_TOKEN", "")


@dataclass(frozen=True)
class SttConfig:
    """기본값이면 모델 서버 없이 가짜 응답을 쓴다."""

    provider: str = "fake"
    url: str = ""
    model: str = "Qwen/Qwen3-ASR-0.6B"
    timeout_ms: int = 1000
    # 실제 목소리에서 오히려 더 틀린 적이 있어, GPU 서버에서 다시 재기 전까지 끈다.
    send_terms: bool = False


@dataclass(frozen=True)
class TranslationConfig:
    """기본값이면 모델 서버 없이 가짜 응답을 쓴다. 제한 시간은 재시도까지 합친 시간이다."""

    provider: str = "fake"
    url: str = ""
    model: str = "google/gemma-4-E4B-it"
    timeout_ms: int = 1000


@dataclass(frozen=True)
class Settings:
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    redis_url: str
    api_base_url: str
    stt: SttConfig = SttConfig()
    translation: TranslationConfig = TranslationConfig()


_REQUIRED = ("livekit_url", "livekit_api_key", "livekit_api_secret", "redis_url", "api_base_url")
_PROVIDERS = ("fake", "vllm")


def load_settings(env: Mapping[str, str] = os.environ) -> Settings:
    """빠진 값이 있으면 시작할 때 이름을 모두 알려 주고 멈춘다. 값은 로그에 남기지 않는다."""
    names = {field: field.upper() for field in _REQUIRED}
    missing = [name for name in names.values() if not env.get(name)]
    for stage in ("STT", "TRANSLATION"):
        if env.get(f"{stage}_PROVIDER") == "vllm" and not env.get(f"{stage}_URL"):
            missing.append(f"{stage}_URL")
    if missing:
        raise RuntimeError(f"환경 변수가 없습니다: {', '.join(missing)}")
    return Settings(
        **{field: env[name] for field, name in names.items()},
        stt=SttConfig(
            **_load_model(env, "STT", SttConfig),
            send_terms=_bool(env, "STT_SEND_TERMS", SttConfig.send_terms),
        ),
        translation=TranslationConfig(**_load_model(env, "TRANSLATION", TranslationConfig)),
    )


def _load_model(
    env: Mapping[str, str], stage: str, default: type[SttConfig] | type[TranslationConfig]
) -> dict[str, str | int]:
    """STT와 번역이 똑같이 쓰는 값 네 개를 읽는다."""
    provider = env.get(f"{stage}_PROVIDER") or default.provider
    if provider not in _PROVIDERS:
        raise RuntimeError(f"{stage}_PROVIDER는 {', '.join(_PROVIDERS)} 중 하나여야 합니다.")
    return {
        "provider": provider,
        "url": env.get(f"{stage}_URL") or default.url,
        "model": env.get(f"{stage}_MODEL") or default.model,
        "timeout_ms": _positive_int(env, f"{stage}_TIMEOUT_MS", default.timeout_ms),
    }


def _bool(env: Mapping[str, str], name: str, default: bool) -> bool:
    raw = env.get(name)
    if not raw:
        return default
    if raw not in ("true", "false"):
        raise RuntimeError(f"{name}는 true 또는 false여야 합니다.")
    return raw == "true"


def _positive_int(env: Mapping[str, str], name: str, default: int) -> int:
    raw = env.get(name)
    if not raw:
        return default
    if not raw.isdecimal() or int(raw) == 0:
        raise RuntimeError(f"{name}는 1 이상의 정수여야 합니다.")
    return int(raw)


@dataclass(frozen=True)
class SpeechEndpoints:
    clone: str
    default: str


def speech_endpoints(env: Mapping[str, str] = os.environ) -> SpeechEndpoints:
    return SpeechEndpoints(env.get("VOICE_CLONE_URL", ""), env.get("VOICE_DEFAULT_URL", ""))
