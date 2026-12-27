import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from infra import release

INFRA = Path(__file__).resolve().parents[1]


class DeploymentActionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.calls = self.root / "calls"
        self.env = {
            "PATH": f"{self.root}:{os.environ['PATH']}",
            "GITHUB_REPOSITORY": "test/pingpong",
            "GITHUB_EVENT_NAME": "push",
        }
        self.fake(
            "gh",
            """
case "$2" in
  'repos/test/pingpong/deployments?environment=dev-media&per_page=1') cat media.json ;;
  'repos/test/pingpong/deployments?environment=dev-worker&per_page=1') cat worker.json ;;
  'repos/test/pingpong/deployments/1/statuses?per_page=1') cat media-status.json ;;
  'repos/test/pingpong/deployments/2/statuses?per_page=1') cat worker-status.json ;;
  *) exit 2 ;;
esac""",
        )
        for service in ("media", "worker"):
            (self.root / f"{service}.json").write_text("[]")
        self.fake("sleep", "exit 0")

    def fake(self, command, script):
        path = self.root / command
        path.write_text("#!/bin/sh\n" + script + "\n")
        path.chmod(0o700)

    def request(self, *args, service="worker"):
        return subprocess.run(
            ["bash", INFRA / "request-deploy.sh", service, *args],
            check=False,
            cwd=self.root,
            env=self.env,
            capture_output=True,
            timeout=10,
        ).returncode

    def target(self, service):
        return subprocess.check_output(
            [sys.executable, "-B", INFRA / "release.py", service],
            cwd=self.root,
            env=self.env,
            timeout=10,
        )

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root)

    def commit(self):
        self.git("add", ".")
        tree = self.git("write-tree").decode().strip()
        rev = (
            self.git(
                "-c",
                "user.name=Test",
                "-c",
                "user.email=ci@example.invalid",
                "commit-tree",
                tree,
                "-m",
                "test",
            )
            .decode()
            .strip()
        )
        self.git("update-ref", "HEAD", rev)

    def record(self, service, output, state="success"):
        self.assertRegex(output, rb"^digest=[a-f0-9]{64}\n$")
        version = output.decode().strip().split("=")[1]
        record = {"id": 1 if service == "media" else 2, "payload": {"digest": version}}
        (self.root / f"{service}.json").write_text(json.dumps([record]))
        statuses = [{"state": state}] if state else []
        (self.root / f"{service}-status.json").write_text(json.dumps(statuses))

    def test_실행_모듈이_없거나_워커_변경이_없으면_건너뛴다(self):
        self.fake("git", "exit 2")
        self.assertEqual(self.target("worker"), b"")
        entry = self.root / "ai-worker/interpretation/worker.py"
        entry.parent.mkdir(parents=True)
        entry.touch()
        self.fake("git", "echo initial")
        initial = self.target("worker")
        self.record("worker", initial)
        self.assertEqual(self.target("worker"), b"")
        self.env["GITHUB_EVENT_NAME"] = "workflow_dispatch"
        self.assertEqual(self.target("worker"), initial)
        self.env["GITHUB_EVENT_NAME"] = "push"
        self.fake("git", "echo fixture")
        self.assertRegex(self.target("worker"), rb"^digest=[a-f0-9]{64}\n$")

    def test_실제_설정_변경이_있는_main_푸시에서만_B를_선택한다(self):
        for event in ("workflow_dispatch", "pull_request", "merge_group"):
            self.env["GITHUB_EVENT_NAME"] = event
            self.assertEqual(self.target("media"), b"")
        self.env["GITHUB_EVENT_NAME"] = "push"

        self.git("init", "-q", "-b", "main")
        self.commit()
        self.record("media", self.target("media"))
        for name in (
            "infra/media/README.md",
            "infra/media/pingpong-livekit.service",
            "infra/media/load-livekit-keys.py",
            "infra/worker/deploy.py",
            "ai-worker/interpretation/worker.py",
            "frontend/index.html",
        ):
            path = self.root / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.touch()
        self.commit()
        self.assertEqual(self.target("media"), b"")
        self.record("worker", self.target("worker"))
        (self.root / "infra/parameters.py").write_text("new loader")
        self.commit()
        self.assertEqual(self.target("media"), b"")
        self.assertRegex(self.target("worker"), rb"^digest=[a-f0-9]{64}\n$")
        for name in ("caddy.json", "livekit.yaml", "compose.yaml"):
            (self.root / "infra/media" / name).write_text("test")
            self.commit()
            self.record("media", self.target("media"))

    def test_연속_병합으로_대기하던_배포가_취소돼도_각_서버의_미배포_변경을_찾는다(
        self,
    ):
        def push(path, value):
            file = self.root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(value)
            self.commit()

        self.git("init", "-q", "-b", "main")
        worker = "ai-worker/interpretation/worker.py"
        media = "infra/media/livekit.yaml"
        push(worker, "initial")
        push(media, "initial")
        for service in ("media", "worker"):
            self.record(service, self.target(service))

        push(worker, "updated")
        push(media, "updated")
        pending = {s: self.target(s) for s in ("media", "worker")}
        # 두 배포 모두 실행되지 않은 상태에서 웹 변경만 병합됐다.
        push("frontend/index.html", "web")
        for service, version in pending.items():
            self.assertTrue(version)
            self.assertEqual(self.target(service), version)

        self.record("media", pending["media"])
        self.record("worker", pending["worker"], "failure")
        push("README.md", "docs")
        self.assertEqual(self.target("media"), b"")
        self.assertEqual(self.target("worker"), pending["worker"])
        self.record("worker", pending["worker"])
        self.assertEqual(self.target("worker"), b"")

    def test_성공이_확인되지_않은_버전은_재시도한다(self):
        self.fake("git", "echo fixture")
        version = self.target("media")
        for state in (None, "pending", "in_progress", "failure", "error", "inactive"):
            with self.subTest(state=state):
                self.record("media", version, state)
                self.assertEqual(self.target("media"), version)

    def test_배포_기록이_문자열이면_버전을_확인하고_깨진_기록은_건너뛰지_않는다(self):
        self.fake("git", "echo fixture")
        version = self.target("media")
        self.record("media", version)
        path = self.root / "media.json"
        record = json.loads(path.read_text())
        record[0]["payload"] = json.dumps(record[0]["payload"])
        path.write_text(json.dumps(record))
        self.assertEqual(self.target("media"), b"")
        record[0]["payload"] = "invalid"
        path.write_text(json.dumps(record))
        self.assertEqual(self.target("media"), version)

    def test_비교한_버전과_다른_배포_요청은_기록과_SSM_호출_전에_거부한다(self):
        self.fake("git", "echo fixture")
        self.fake("gh", "touch calls; exit 1")
        self.fake("aws", "touch calls; exit 1")
        reply = subprocess.run(
            [sys.executable, INFRA / "release.py", "media", "--deploy", "a" * 64],
            check=False,
            cwd=self.root,
            env=self.env,
            capture_output=True,
            timeout=10,
        )
        self.assertNotEqual(reply.returncode, 0)
        self.assertIn("검사한 버전", reply.stderr.decode())
        self.assertFalse(self.calls.exists())

    @patch.dict(os.environ, GITHUB_SHA="1" * 40, INSTANCE_ID="i-" + "2" * 17)
    def test_SSM_성공을_확인한_서버만_성공으로_기록한다(self):
        for service in ("media", "worker"):
            for success in (True, False):
                with (
                    self.subTest(service=service, success=success),
                    patch.object(
                        release, "deployments", return_value={"id": 123}
                    ) as api,
                    patch.object(subprocess, "run") as request,
                ):
                    if success:
                        release.deploy(service, "a" * 64)
                    else:
                        request.side_effect = subprocess.CalledProcessError(1, "ssm")
                        with self.assertRaises(subprocess.CalledProcessError):
                            release.deploy(service, "a" * 64)
                    create, result = api.call_args_list
                    self.assertEqual(create.kwargs["environment"], f"dev-{service}")
                    self.assertEqual(create.kwargs["payload"], {"digest": "a" * 64})
                    self.assertEqual(create.kwargs["ref"], "1" * 40)
                    self.assertFalse(create.kwargs["auto_merge"])
                    self.assertEqual(
                        request.call_args.args[0][-3:],
                        [service, "i-" + "2" * 17, "a" * 64],
                    )
                    self.assertEqual(result.args, ("/123/statuses",))
                    self.assertEqual(
                        result.kwargs["state"], "success" if success else "failure"
                    )

    def test_B는_미디어_전용_문서에만_요청한다(self):
        self.fake("aws", 'echo "$*" >> calls; echo Success')
        self.assertEqual(self.request("i-" + "2" * 17, "b" * 64, service="media"), 0)
        first, _ = self.calls.read_text().splitlines()
        self.assertIn("--document-name PingPong-Dev-Deploy-Media", first)
        self.assertIn("--parameters MediaDigest=" + "b" * 64, first)

    def test_실행_기록을_기다리고_해당_문서와_인스턴스만_사용한다(self):
        self.fake(
            "aws",
            """
echo "$*" >> calls
case "$2" in
    send-command) echo command-id ;;
    get-command-invocation)
        if [ ! -e pending ]; then
            touch pending
            echo InvocationDoesNotExist >&2
            exit 1
        fi
        echo Success ;;
    *) exit 1 ;;
esac""",
        )
        instance = "i-" + "1" * 17
        digest = "a" * 64
        self.assertEqual(self.request(instance, digest), 0)
        send, first, second = self.calls.read_text().splitlines()
        self.assertIn("--document-name PingPong-Dev-Deploy-Worker", send)
        self.assertIn(
            f"--instance-ids {instance} --parameters WorkerDigest={digest}", send
        )
        self.assertIn(f"--instance-id {instance} --command-id command-id", first)
        self.assertEqual(first, second)

    def test_입력_오류와_배포_실패는_GitHub에_실패로_보고한다(self):
        self.fake("aws", 'echo "$*" >> calls\necho Failed')
        instance = "i-" + "1" * 17
        self.assertNotEqual(self.request("invalid", "a" * 64), 0)
        self.assertNotEqual(self.request(instance, "invalid"), 0)
        self.assertFalse(self.calls.exists())
        self.assertNotEqual(self.request(instance, "a" * 64), 0)
