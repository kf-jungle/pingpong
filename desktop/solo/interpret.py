"""로컬 16 kHz 음성을 번역한다. 음성, 인식문, 토큰은 이 프로세스 밖으로 나가지 않는다."""

import re
from copy import copy
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

import ctranslate2
import numpy as np
import sentencepiece
import sherpa_onnx as sherpa

from commands import LANGUAGES, clean, conflicts, consistent, korean_callout, signals, usable

RATE = 16000
FRAME = 512
# SenseVoice가 알려 주는 언어 중 반대 지시를 거르는 규칙이 있는 것만 통역한다.
HEARD = {"<|ja|>": "ja", "<|en|>": "en", "<|zh|>": "zh", "<|ko|>": "ko"}
HELLO = {"ja": "こんにちは", "en": "Hello", "zh": "你好", "ko": "안녕하세요"}


@dataclass(frozen=True)
class Translation:
    text: str
    asr_ms: int
    translation_ms: int


class Skip(Exception):
    """특정 발화만 버리고 다음 발화를 받을 수 있는 오류다."""


def detector(root: Path) -> sherpa.VoiceActivityDetector:
    cfg = sherpa.VadModelConfig()
    cfg.sample_rate = RATE
    cfg.silero_vad.model = str(root / "silero_vad.onnx")
    cfg.silero_vad.threshold = 0.5
    cfg.silero_vad.min_speech_duration = 0.096
    cfg.silero_vad.min_silence_duration = 0.192
    cfg.silero_vad.max_speech_duration = 12
    return sherpa.VoiceActivityDetector(cfg, buffer_size_in_seconds=16)


class Interpreter:
    def __init__(self, root: Path, source: str, target: str) -> None:
        if source not in (*LANGUAGES, "auto") or target not in LANGUAGES or source == target:
            raise ValueError("LANGUAGE")
        self.source = source
        self.target = target
        self.asr = sherpa.OfflineRecognizer.from_sense_voice(
            model=str(root / "asr/model.int8.onnx"),
            tokens=str(root / "asr/tokens.txt"),
            num_threads=3,
            language=source,
            use_itn=True,
        )
        self.mt = ctranslate2.Translator(
            str(root / "mt"), device="cpu", compute_type="auto", intra_threads=3
        )
        self.tokenizer = sentencepiece.SentencePieceProcessor(
            model_file=str(root / "mt/sentencepiece.bpe.model")
        )

    def warmup(self) -> None:
        self.recognize(np.zeros(RATE, dtype=np.float32))
        for source in ("en", "zh", "ja") if self.source == "auto" else (self.source,):
            self.using(source).model_translate(HELLO[source])

    def using(self, source: str) -> "Interpreter":
        """모델은 함께 쓰고 검사 규칙과 번역 방향만 이 언어로 바꾼다."""
        engine = copy(self)
        engine.source = source
        return engine

    def pick(self, audio: np.ndarray) -> tuple["Interpreter", str]:
        """발화마다 언어를 판별한다. 여러 팀원이 서로 다른 언어를 쓸 수 있다."""
        text, language = self.listen(audio)
        if not text:
            raise Skip("UNCLEAR")
        if language is None:
            raise Skip("LANGUAGE")
        # 영어나 중국어로 판별했는데 한글이나 가나가 섞이면 잘못 판별한 것이다.
        if (language != "ko" and re.search(r"[가-힣]", text)) or (
            language != "ja" and re.search(r"[ぁ-ヿ]", text)
        ):
            raise Skip("UNCERTAIN")
        return self.using(language), text

    def recognize(self, audio: np.ndarray, *, alternate: bool = False) -> str:
        return self.listen(audio, alternate=alternate)[0]

    def listen(self, audio: np.ndarray, *, alternate: bool = False) -> tuple[str, str | None]:
        stream = self.asr.create_stream()
        # VAD 프레임 경계마다 달라지는 무음 길이가 짧은 명령의 인식을 흔든다.
        # 음량이 작은 첫 자음과 끝 자음을 보존하면서 무음만 정규화한다.
        if not alternate:
            edges = np.flatnonzero(np.abs(audio) > 0.004)
            if edges.size:
                audio = audio[edges[0] : edges[-1] + 1]
        leading = 480 if self.source in ("en", "auto") and not alternate else 1600
        stream.accept_waveform(RATE, np.pad(audio, (leading, 2400 if alternate else 3200)))
        self.asr.decode_stream(stream)
        result = stream.result
        if result.event not in ("", "<|Speech|>"):
            return "", None
        language = HEARD.get(result.lang)
        text = clean(result.text)
        # 일본어 어미 한가운데 들어가는 인식기 공백이 금지 표현을 가리지 않게 한다.
        if language == "ja" and self.source == "auto":
            text = text.replace(" ", "")
        return text, language

    def model_translate(self, text: str) -> str:
        pieces = self.tokenizer.encode(text, out_type=str)
        tokens = [f"__{self.source}__", *pieces, "</s>"]
        result = self.mt.translate_batch(
            [tokens],
            target_prefix=[[f"__{self.target}__"]],
            beam_size=2,
            max_decoding_length=80,
            no_repeat_ngram_size=3,
        )[0].hypotheses[0]
        if len(result) >= 80:
            return ""
        return clean(self.tokenizer.decode(result[1:]))

    def read_short(
        self, audio: np.ndarray, first: str, *, auto: "Interpreter | None" = None
    ) -> str:
        def retry_text(samples: np.ndarray, *, alternate: bool = False) -> str:
            if auto is None:
                return self.recognize(samples, alternate=alternate)
            text, language = auto.listen(samples, alternate=alternate)
            if language != self.source:
                raise Skip("UNCERTAIN")
            return text

        second = retry_text(audio, alternate=True)
        if not usable(first, self.source) or not usable(second, self.source):
            raise Skip("UNCLEAR")
        cues = signals(first, self.source)
        if cues != signals(second, self.source) or conflicts(
            first, second, self.source, self.source
        ):
            raise Skip("UNCERTAIN")
        if self.target != "ko":
            return first
        # 한쪽만 완전한 게임 지시로 인식된 경우를 구별한다. 단어를 만들어 넣거나
        # 양쪽의 일부를 조합하지 않는다. 서로 다른 두 명령이 나오면 재생하지 않는다.
        choices = [first, second]
        matches = [korean_callout(text, self.source) for text in choices]
        if not any(matches) and cues[2] and len(audio) < RATE * 1.6:
            # 매우 짧은 금지 표현은 말끝의 자음과 동음이의어에 특히 민감하다.
            # 한 번 더 속도를 바꿔 읽어도 원래 부정과 방향이 유지되어야 한다.
            scale = 0.93 if self.source == "zh" else 1.07
            index = np.arange(len(audio))
            retry = np.interp(np.arange(0, len(audio), 1 / scale), index, audio)
            extra = retry_text(retry.astype(np.float32))
            if signals(extra, self.source) == cues and not any(
                conflicts(text, extra, self.source, self.source) for text in choices
            ):
                choices.append(extra)
                matches.append(korean_callout(extra, self.source))
        if len(set(filter(None, matches))) > 1:
            raise Skip("UNCERTAIN")
        return next((text for text, match in zip(choices, matches, strict=True) if match), first)

    def translate(self, audio: np.ndarray) -> Translation:
        if (
            audio.ndim != 1
            or not RATE // 12 <= len(audio) <= RATE * 10
            or not np.isfinite(audio).all()
            or np.max(np.abs(audio)) < 0.003
        ):
            raise Skip("UNCLEAR")
        start = perf_counter()
        engine = self
        try:
            if self.source == "auto":
                engine, source = self.pick(audio)
            else:
                source = self.recognize(audio)
            # 짧은 지시는 원래 VAD 구간으로도 읽는다. 반대 지시가 나왔을 때
            # 번역기가 어느 한쪽을 임의로 전달하지 않게 한다.
            if len(audio) < RATE * 4:
                source = engine.read_short(
                    audio, source, auto=self if self.source == "auto" else None
                )
        except (ValueError, RuntimeError) as exc:
            raise Skip("ASR") from exc
        recognized = perf_counter()
        if not usable(source, engine.source):
            raise Skip("UNCLEAR")
        if engine.source == self.target:
            return Translation(source, round((recognized - start) * 1000), 0)
        try:
            result = korean_callout(source, engine.source) if self.target == "ko" else None
            result = result or engine.model_translate(source)
        except (ValueError, RuntimeError) as exc:
            raise Skip("TRANSLATION") from exc
        if not consistent(source, result, engine.source, self.target):
            raise Skip("UNCERTAIN")
        return Translation(
            result, round((recognized - start) * 1000), round((perf_counter() - recognized) * 1000)
        )
