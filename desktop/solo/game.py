"""선택한 가상 입력 또는 로컬 WAV를 같은 48 kHz 처리기에 10ms씩 보낸다."""

import json
import os
import re
import sys
import wave
from contextlib import ExitStack
from pathlib import Path
from threading import Thread
from time import monotonic, sleep

import numpy as np
import sounddevice as sd

from assets import LAB, LIVE, verify
from game_audio import STEP, N, Sound

VIRTUAL = re.compile(r"blackhole|cable|virtual|loopback|voicemeeter|stereo mix|teams audio", re.I)


def send(event: dict) -> None:
    print(json.dumps(event, allow_nan=False), flush=True)


def devices() -> dict:
    ins, outs = [], []
    hosts = sd.query_hostapis()
    for item in sd.query_devices():
        api = hosts[item["hostapi"]]["name"]
        name = item["name"]
        desc = dict(index=item["index"], name=name)
        if api not in ("Windows WASAPI", "Core Audio"):
            continue
        cable = (api == "Core Audio" and name == "BlackHole 2ch") or (
            api == "Windows WASAPI"
            and re.fullmatch(
                r"CABLE(?:-[BCD])? Out(?:put)? \(VB-Audio (?:Virtual Cable|Cable [BCD])\)",
                name,
                re.I,
            )
        )
        if cable and item["max_input_channels"] >= 2:
            ins.append(desc)
        if item["max_output_channels"] >= 2 and not VIRTUAL.search(name):
            outs.append(desc)
    return dict(kind="devices", inputs=ins, outputs=outs)


def validate(config: dict, listing: dict) -> None:
    if config.get("consent") is not True or config.get("output") not in listing["outputs"]:
        raise ValueError("DEVICE")
    if config.get("path"):
        if config.get("input") is not None or config.get("preset") == "discord":
            raise ValueError("DEVICE")
        path = Path(config["path"])
        if path.suffix.lower() != ".wav" or path.is_symlink() or not path.is_file():
            raise ValueError("FILE")
    elif config.get("input") not in listing["inputs"]:
        raise ValueError("DEVICE")


def process(config: dict, root: Path) -> None:
    from game_mix import GameMix

    validate(config, devices())
    preset = config["preset"]
    direct = preset == "discord"
    required = LIVE
    if not direct:
        model = "dpdfnet2_48khz_hr.onnx" if preset == "dpdf" else "bandit_v2_speech.onnx"
        required = LIVE | {model: LAB[model]}
    verify(root, required)
    volume = config.get("volume", 0.0 if direct else 0.6)
    strength = config.get("suppression", 1.0)
    voice_gain = config.get("voice_gain", 1.0)
    if not all(0 <= v <= 1 for v in (volume, strength, voice_gain)):
        raise ValueError("CONFIG")
    with ExitStack() as stack:
        audio = Sound(root, bool(config.get("path")), volume)
        stack.callback(audio.close)
        if direct:
            audio.direct()
        else:
            audio.suppression(strength)
        file = None
        if config.get("path"):
            file = stack.enter_context(wave.open(config["path"], "rb"))
            if (file.getframerate(), file.getnchannels(), file.getsampwidth()) != (
                48000,
                2,
                2,
            ) or not file.getnframes():
                raise ValueError("FILE")
        mix = GameMix(root, preset, config["source"], send, config.get("spoken") is True)
        stack.callback(mix.close)
        samples = 0
        tail = None
        block = np.empty((N, 2), "f")
        buffered = np.empty((0, 2), "f")
        peak = 0.0

        def feed_file() -> None:
            nonlocal tail
            if not file:
                return
            while audio.buffered < 160:
                raw = file.readframes(N)
                if not raw and tail is None:
                    tail = file.tell() / 48000
                pcm = np.frombuffer(raw, "<i2").astype("f").reshape(-1, 2) / 32768
                if len(pcm) < N:
                    pcm = np.pad(pcm, ((0, N - len(pcm)), (0, 0)))
                audio.feed(pcm)

        def elapsed() -> float:
            return audio.count * N / 48000

        feed_file()
        stream = stack.enter_context(audio.stream(config))
        device_ms = round(1000 * float(np.sum(stream.latency)))
        send(dict(kind="running"))
        last = monotonic()
        while True:
            if audio.failed or not stream.active or monotonic() - last > 2:
                raise RuntimeError("STALLED")
            if not audio.read(block):
                sleep(0.002)
                continue
            last = monotonic()
            if file and audio.buffered < 100:
                feed_file()
            peak = max(peak, float(np.abs(block).max()))
            buffered = np.concatenate((buffered, block))
            # Native effects output never waits on this 10 ms analysis path.
            if len(buffered) >= STEP:
                mix.queued = bool(audio.queued)
                mix.push(buffered[:STEP], elapsed)
                buffered = buffered[STEP:]
                samples += STEP
                while len(mix.tts) and audio.queued < 48:
                    chunk = mix.tts[:N] * voice_gain
                    if len(chunk) < N:
                        chunk = np.pad(chunk, (0, N - len(chunk)))
                    audio.enqueue(np.column_stack((chunk, chunk)))
                    mix.tts = mix.tts[N:]
                if samples % 24000 == 0:
                    send(
                        dict(
                            kind="level",
                            peak=min(1.0, peak),
                            ms=0 if direct else 2 * N // 48,
                            device=device_ms,
                            gaps=audio.gaps,
                        )
                    )
                    peak = 0.0
            if (
                tail is not None
                and samples / 48000 >= tail + 0.72
                and not mix.busy
                and not audio.queued
            ):
                break
        stream.stop()


def watch_parent() -> None:
    sys.stdin.buffer.read(1)
    os._exit(0)


def main(root: Path) -> None:
    try:
        msg = json.loads(sys.stdin.buffer.readline(32768))
        if msg.get("kind") == "devices":
            send(devices())
            return
        Thread(target=watch_parent, daemon=True).start()
        process(msg, root)
        send(dict(kind="finished"))
    except (wave.Error, EOFError):
        send(dict(kind="error", code="FILE"))
    except (sd.PortAudioError, OSError):
        send(dict(kind="error", code="DEVICE"))
    except Exception as exc:  # noqa: BLE001 - 금지된 경로·장치명·발화가 진단으로 전달되지 않게 한다.
        code = str(exc)
        send(
            dict(
                kind="error",
                code=code if code in {"DEVICE", "FILE", "VOICE", "STALLED"} else "MODEL",
            )
        )
    # stdin 감시 스레드와 대기 중인 네이티브 추론은 이 세션에만 속한다.
    os._exit(0)
