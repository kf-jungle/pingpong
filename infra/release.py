"""CI와 서버가 같은 경로의 Git 목록으로 배포 버전을 확인한다."""

import argparse
import hashlib
import json
import os
import subprocess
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
    # 테스트만 바뀌면 서버 A를 다시 띄우지 않는다. 환경변수 이름은 새 컨테이너부터 적용된다.
    "backend": (
        "backend/.dockerignore",
        "backend/Dockerfile",
        "backend/build.gradle",
        "backend/gradle",
        "backend/gradlew",
        "backend/settings.gradle",
        "backend/src/main",
        "infra/compose.backend.yaml",
        "infra/parameters.py",
    ),
    # 화면은 contracts의 동의 문구를 가져다 쓴다. 웹은 다시 올려도 끊기지 않으므로 넓게 잡는다.
    "web": ("contracts", "frontend"),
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


def deployments(path: str, **data):
    endpoint = f"repos/{os.environ['GITHUB_REPOSITORY']}/deployments{path}"
    command = ["gh", "api", endpoint]
    if data:
        command.extend(["--method", "POST", "--input", "-"])
    return json.loads(
        subprocess.check_output(
            command, input=json.dumps(data).encode() if data else None, timeout=30
        )
    )


def already_deployed(service: str, version: str) -> bool:
    # 취소 직전에 서버 교체가 끝났을 수도 있다. 최근 시도가 미확정이면 과거 성공 기록으로 건너뛰지 않는다.
    recent = deployments(f"?environment=dev-{service}&per_page=1")
    if not recent:
        return False
    deployment = recent[0]
    payload = deployment["payload"]
    if isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except json.JSONDecodeError:
            return False
    if not isinstance(payload, dict) or payload.get("digest") != version:
        return False
    statuses = deployments(f"/{deployment['id']}/statuses?per_page=1")
    return bool(statuses) and statuses[0]["state"] == "success"


def deploy_command(service: str, version: str) -> list[str]:
    # A와 웹은 검사한 이미지와 빌드 파일을 그대로 배포한다. B와 C는 서버가 버전으로 파일을 받는다.
    if service == "backend":
        return ["bash", "infra/request-backend.sh", os.environ["IMAGE_DIGEST"]]
    if service == "web":
        return ["bash", "infra/deploy-web.sh", os.environ["WEB_DIST"]]
    instance = os.environ["INSTANCE_ID"]
    return ["bash", "infra/request-deploy.sh", service, instance, version]


def deploy(service: str, version: str) -> None:
    command = deploy_command(service, version)
    # 워크플로의 네 가지 필수 검사 이후에만 호출한다. 검사한 커밋에 다른 변경을 자동 병합하지 않는다.
    record = deployments(
        "",
        ref=os.environ["GITHUB_SHA"],
        environment=f"dev-{service}",
        auto_merge=False,
        required_contexts=[],
        payload={"digest": version},
    )
    statuses = f"/{record['id']}/statuses"
    try:
        subprocess.run(
            command,
            env={k: v for k, v in os.environ.items() if k != "GH_TOKEN"},
            check=True,
            timeout=960,
        )
    except (OSError, subprocess.SubprocessError) as error:
        if (
            service == "worker"
            and isinstance(error, subprocess.CalledProcessError)
            and error.returncode == os.EX_TEMPFAIL
        ):
            # 성공으로 남기면 워커가 다시 바뀔 때까지 이 버전을 배포하지 않는다.
            deployments(statuses, state="failure", description="통화 중이라 미룸")
            print(
                "::warning title=워커 배포 미룸::통화 중이라 이전 워커를 그대로 두었습니다. "
                "다음 main 푸시나 수동 실행 때 다시 배포합니다."
            )
            return
        deployments(statuses, state="failure")
        raise
    # 서버 기동이나 연결, 워커 등록, 웹 게시를 확인한 뒤에만 성공으로 남긴다.
    deployments(statuses, state="success")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("service", choices=PATHS)
    parser.add_argument("--deploy", metavar="DIGEST")
    args = parser.parse_args()
    service = args.service
    event = os.environ["GITHUB_EVENT_NAME"]
    # 수동 실행이 대기 중이던 푸시를 대신할 수 있어 고르지 않은 서비스도 비교한다. B는 푸시에서만 배포한다.
    manual = event == "workflow_dispatch" and service != "media"
    if event != "push" and not manual:
        return
    if service == "worker" and not Path("ai-worker/interpretation/worker.py").is_file():
        return
    version = digest(manifest(Path.cwd(), service))
    if args.deploy is not None:
        if args.deploy != version:
            raise ValueError("검사한 버전과 배포 요청 버전이 다릅니다.")
        deploy(service, version)
        return
    # 환경변수 값처럼 저장소 밖의 변경은 비교로 알 수 없어 수동 실행에서 고른 서버는 다시 배포한다.
    forced = manual and os.environ.get("REDEPLOY") == service
    if forced or not already_deployed(service, version):
        print(f"digest={version}")


if __name__ == "__main__":
    main()
