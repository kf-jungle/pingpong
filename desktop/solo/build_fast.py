"""Build-time only. Extract the pinned RNNoise binary without installing the Python wrapper."""

import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path
from urllib.request import urlopen

WHEELS = {
    "mac": (
        "b4/e5/6c85b7d8aaee8e04f730fdbd8295f1d3e5d6dcfb5c1cf8f8b7b22a1fccc7/pyrnnoise-0.4.6-py3-none-macosx_26_0_universal2.whl",
        "6110acdbb1aa992fc4122cc5a23d8efa07553abca9cd867c11cb2a64c94f73e8",
        "librnnoise.dylib",
    ),
    "win": (
        "e3/a0/d15da42873e1a8474c9147de59845345ba91e495e6a2f505dfd30d39cfde/pyrnnoise-0.4.6-py3-none-win_amd64.whl",
        "f34c07815581e110a84e820e7abf452578ad6d2d8af4b4178e2541d247e2d634",
        "rnnoise.dll",
    ),
}


def build(platform: str) -> None:
    dest = Path("build") / ("fast-" + platform)
    dest.mkdir(parents=True, exist_ok=True)
    url, digest, library = WHEELS[platform]
    cache = dest.parent / url.split("/")[-1]
    if not cache.exists():
        with urlopen("https://files.pythonhosted.org/packages/" + url, timeout=60) as response:
            cache.write_bytes(response.read())
    if hashlib.sha256(cache.read_bytes()).hexdigest() != digest:
        raise ValueError("HASH")
    with zipfile.ZipFile(cache) as z:
        (dest / library).write_bytes(z.read("pyrnnoise-0.4.6.data/purelib/pyrnnoise/" + library))
        (dest / "LICENSE-pyrnnoise").write_bytes(
            z.read("pyrnnoise-0.4.6.dist-info/licenses/LICENSE")
        )
    if platform == "mac":
        args = ["xcrun", "clang", "-dynamiclib", "-o", str(dest / "fast.dylib")]
    else:
        args = [
            "uv",
            "run",
            "--no-project",
            "--with",
            "ziglang==0.14.1",
            "python",
            "-m",
            "ziglang",
            "cc",
            "-target",
            "x86_64-windows-gnu",
            "-shared",
            "-o",
            str(dest / "fast.dll"),
        ]
    subprocess.run([*args, "-std=c11", "-Wall", "-Wextra", "-O3", "fast.c"], check=True)


if __name__ == "__main__":
    build(sys.argv[1])
