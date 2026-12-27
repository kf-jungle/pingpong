"""CI와 서버가 같은 경로의 Git 목록으로 배포 버전을 확인한다."""

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

REPOSITORY = "https://github.com/kf-jungle/pingpong.git"
ROOTS = {"media": "infra/media", "worker": "ai-worker"}
MEDIA_FILES = ("compose.yaml", "livekit.yaml", "caddy.json")
WORKER_LOADER = "infra/parameters.py"
PATHS = {
    "media": tuple(f"infra/media/{name}" for name in MEDIA_FILES),
    "worker": (
        "ai-worker/interpretation",
        "ai-worker/pyproject.toml",
        "ai-worker/uv.lock",
        WORKER_LOADER,
    ),
}


def git(repo: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", *args], cwd=repo, timeout=90)


def manifest(repo: Path, service: str) -> bytes:
    # 파일 경로, 권한, Git 객체 ID를 같은 순서로 읽는다. 테스트나 문서 변경은 제외한다.
    return git(repo, "ls-tree", "-r", "-z", "HEAD", "--", *PATHS[service])


def digest(tree: bytes) -> str:
    return hashlib.sha256(tree).hexdigest()


def download(service: str, expected: str, dest: Path) -> None:
    # 외부에서 저장소 주소나 임의 브랜치를 받지 않는다. 체크아웃 없이 일반 파일만 꺼낸다.
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp)
        git(
            repo,
            "clone",
            "--bare",
            "--single-branch",
            "--branch",
            "main",
            "--depth=1",
            "--no-tags",
            REPOSITORY,
            ".",
        )
        tree = manifest(repo, service)
        if digest(tree) != expected:
            raise RuntimeError("검증한 버전과 현재 main의 파일이 다릅니다.")
        for record in tree.rstrip(b"\0").split(b"\0"):
            meta, name = record.split(b"\t", 1)
            mode, kind, oid = meta.split()
            # 워커와 로더를 한 디렉터리에 담아 심볼릭 링크 하나로 함께 전환한다.
            path = Path(name.decode())
            if service != "worker" or path != Path(WORKER_LOADER):
                path = path.relative_to(ROOTS[service])
            if (
                mode not in (b"100644", b"100755")
                or kind != b"blob"
                or ".." in path.parts
                or path.is_absolute()
            ):
                raise RuntimeError("지원하지 않는 배포 파일입니다.")
            target = dest / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(git(repo, "cat-file", "blob", oid.decode()))


def target(service: str) -> None:
    if service not in PATHS:
        raise ValueError("배포 대상을 확인하세요.")
    event = os.environ["GITHUB_EVENT_NAME"]
    if service == "worker" and not Path("ai-worker/interpretation/worker.py").is_file():
        return
    if event == "push":
        before = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())["before"]
        if not re.fullmatch("[0-9a-f]{40}", before) or before == "0" * 40:
            raise ValueError("변경 전 버전을 확인할 수 없습니다.")
        changed = git(
            Path.cwd(), "diff", "--name-only", before, "HEAD", "--", *PATHS[service]
        )
        if not changed:
            return
    elif event != "workflow_dispatch" or service != "worker":
        return
    print(f"digest={digest(manifest(Path.cwd(), service))}")


if __name__ == "__main__":
    target(sys.argv[1])
