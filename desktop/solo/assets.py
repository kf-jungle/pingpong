"""모델 설치는 명시적으로 실행한다. 수신 중에는 네트워크를 사용하지 않는다."""

import argparse
import hashlib
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "models"
HF = "https://huggingface.co"
ASR = f"{HF}/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07"
MT = f"{HF}/mydubber-org/m2m100-418M-ct2-int8/resolve/71ff251591f41fa743595db5577a144460d77296"
LIVE = {
    "asr/model.int8.onnx": (
        f"{ASR}/model.int8.onnx",
        "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51",
    ),
    "asr/tokens.txt": (
        f"{ASR}/tokens.txt",
        "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc",
    ),
    "asr/LICENSE": (
        f"{ASR}/LICENSE",
        "221c6df10b0931a5629adad671ea48fb7747e034c414b6d2bfa275bc3dd4ea17",
    ),
    "mt/config.json": (
        f"{MT}/config.json",
        "72901fbd8abd89fb5cf4a388f26fc681f5c4c58a1e1a88b30b879f107270e7ee",
    ),
    "mt/model.bin": (
        f"{MT}/model.bin",
        "590e9c7e229e84de8affe7b15487660a286d3d76e44a4ca10e33099b198d9a76",
    ),
    "mt/sentencepiece.bpe.model": (
        f"{MT}/sentencepiece.bpe.model",
        "d8f7c76ed2a5e0822be39f0a4f95a55eb19c78f4593ce609e2edbc2aea4d380a",
    ),
    "mt/shared_vocabulary.json": (
        f"{MT}/shared_vocabulary.json",
        "18916ac68f9ac8fbd5250ca603dcb3861aac8672924d93a8dadc82eb3147f941",
    ),
    "mt/LICENSE": (
        f"{MT}/LICENSE",
        "52412d7bc7ce4157ea628bbaacb8829e0a9cb3c58f57f99176126bc8cf2bfc85",
    ),
    "silero_vad.onnx": (
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
        "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
    ),
}
LAB = {
    "dpdfnet2_48khz_hr.onnx": (
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet2_48khz_hr.onnx",
        "0b399f8a58dc4d70d8cd97541f5c39869406145193b957d00a03b66070944928",
    ),
    "bandit_v2_speech.onnx": (
        f"{HF}/rostrumstudios/bandit-v2/resolve/45ebc82c605dd67b730a357ff0917cf1add6e2a6/bandit_v2_speech.onnx",
        "33a0c717281c33d582a6d958da12c7e50aa2a91281f0e8e525784b236bf509fb",
    ),
}


NOTICES = {
    "notices/bandit.license": (
        "https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt",
        "28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5",
    ),
    "notices/dpdf.license": (
        "https://raw.githubusercontent.com/ceva-ip/DPDFNet/main/LICENSE",
        "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4",
    ),
    "notices/sense.license": (
        "https://raw.githubusercontent.com/QwenAudio/SenseVoice/995f3f014d60436dd3f0272b1cad4daa6a46d35c/MODEL_LICENSE.md",
        "43e61671aac902b3b60ca4f86f66c0e2b682f1326140ff3a7a7f602b184d8f91",
    ),
    "notices/silero.license": (
        "https://raw.githubusercontent.com/snakers4/silero-vad/master/LICENSE",
        "2e63e9a38b6e8fc0c7bc37ce174caca1862870856c6daf5697cfb785e925520b",
    ),
}


def valid(file: Path, digest: str) -> bool:
    if not file.is_file():
        return False
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest() == digest


def verify(root: Path, files: dict[str, tuple[str, str]]) -> None:
    for name, (_, digest) in files.items():
        if not valid(root / name, digest):
            raise ValueError(name)


def install(root: Path, files: dict[str, tuple[str, str]]) -> None:
    from shutil import copyfileobj
    from urllib.request import urlopen

    for name, (url, digest) in files.items():
        file = root / name
        if valid(file, digest):
            continue
        file.parent.mkdir(parents=True, exist_ok=True)
        print(f"모델 준비 중 · {name}", flush=True)
        with tempfile.TemporaryDirectory(dir=file.parent) as tmp:
            part = Path(tmp) / "download"
            with urlopen(url, timeout=90) as response, part.open("wb") as out:
                copyfileobj(response, out)
            if not valid(part, digest):
                raise ValueError(f"모델 파일이 올바르지 않습니다. {name}")
            part.replace(file)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lab", action="store_true")
    args = parser.parse_args()
    install(ROOT, LIVE | LAB | NOTICES if args.lab else LIVE)
    print("모델 확인 완료")
