import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

INFRA = Path(__file__).resolve().parents[1]


class DeploymentActionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.calls = self.root / "calls"
        self.event = self.root / "event"
        self.env = {
            "PATH": f"{self.root}:{os.environ['PATH']}",
            "GITHUB_EVENT_PATH": str(self.event),
            "GITHUB_EVENT_NAME": "push",
        }
        self.event.write_text(json.dumps({"before": "1" * 40}))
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

    def test_실행_모듈이_없거나_워커_변경이_없으면_건너뛴다(self):
        self.fake("git", "exit 2")
        self.assertEqual(self.target("worker"), b"")
        entry = self.root / "ai-worker/interpretation/worker.py"
        entry.parent.mkdir(parents=True)
        entry.touch()
        self.fake("git", "exit 0")
        self.assertEqual(self.target("worker"), b"")
        self.fake("git", "echo fixture")
        self.assertRegex(self.target("worker"), rb"^digest=[a-f0-9]{64}\n$")

    def test_실제_설정_변경이_있는_main_푸시에서만_B를_선택한다(self):
        for event in ("workflow_dispatch", "pull_request", "merge_group"):
            self.env["GITHUB_EVENT_NAME"] = event
            self.assertEqual(self.target("media"), b"")
        self.env["GITHUB_EVENT_NAME"] = "push"

        def git(*args):
            return subprocess.check_output(["git", *args], cwd=self.root)

        def commit():
            git("add", ".")
            tree = git("write-tree").decode().strip()
            rev = (
                git(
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
            git("update-ref", "HEAD", rev)
            return rev

        git("init", "-q", "-b", "main")
        before = commit()
        self.event.write_text(json.dumps({"before": before}))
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
        commit()
        self.assertEqual(self.target("media"), b"")
        self.event.write_text(
            json.dumps({"before": git("rev-parse", "HEAD").decode().strip()})
        )
        (self.root / "infra/parameters.py").write_text("new loader")
        commit()
        self.assertEqual(self.target("media"), b"")
        self.assertRegex(self.target("worker"), rb"^digest=[a-f0-9]{64}\n$")
        for name in ("caddy.json", "livekit.yaml", "compose.yaml"):
            self.event.write_text(
                json.dumps({"before": git("rev-parse", "HEAD").decode().strip()})
            )
            (self.root / "infra/media" / name).write_text("test")
            commit()
            self.assertRegex(self.target("media"), rb"^digest=[a-f0-9]{64}\n$")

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
