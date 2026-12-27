import re
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import call, patch

from infra.media import deploy


class MediaDeployTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.original = deploy.files(Path(__file__).resolve().parents[1] / "media")
        self.new = self.original.copy()
        for name, data in self.original.items():
            (self.root / name).write_bytes(data)
        self.loader = self.root / "load-livekit-keys.py"
        self.loader.write_text("untouched")
        base = patch.object(deploy, "BASE", self.root)
        base.start()
        self.addCleanup(base.stop)
        fetch = patch.object(deploy.release, "download", side_effect=self.fetch)
        fetch.start()
        self.addCleanup(fetch.stop)
        for name in ("preflight", "run", "check_connections"):
            mock = patch.object(deploy, name)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)

    def fetch(self, service, expected, dest):
        self.assertEqual(service, "media")
        for name, data in self.new.items():
            (dest / name).write_bytes(data)

    def test_같은_설정은_재기동하지_않는다(self):
        deploy.deploy("a" * 64)
        self.check_connections.assert_called_once()
        self.run.assert_not_called()
        self.preflight.assert_not_called()

    def test_이미_설치된_설정도_연결_확인에_실패하면_배포_실패로_보고한다(self):
        self.check_connections.side_effect = RuntimeError("TURN")
        with self.assertRaisesRegex(RuntimeError, "TURN"):
            deploy.deploy("a" * 64)
        self.run.assert_not_called()

    def test_Caddy만_변경하면_통화_중계와_인증_파일을_유지한다(self):
        self.new["caddy.json"] += b"\n"
        deploy.deploy("b" * 64)
        self.run.assert_called_once()
        args = self.run.call_args.args
        self.assertEqual(args[-1], "caddy")
        self.assertIn("--no-deps", args)
        self.assertEqual(deploy.files(self.root), self.new)
        self.assertEqual(self.loader.read_text(), "untouched")

    def test_LiveKit_설정만_변경하면_Caddy는_유지한다(self):
        self.new["livekit.yaml"] += b"\n"
        deploy.deploy("c" * 64)
        self.assertIn(
            call("systemctl", "restart", deploy.LIVEKIT), self.run.call_args_list
        )
        self.assertTrue(all(c.args[0] == "systemctl" for c in self.run.call_args_list))

    def test_이미지는_변경된_서비스만_교체한다(self):
        self.new["compose.yaml"] = re.sub(
            rb"(livekit/caddyl4@sha256:)[0-9a-f]{64}",
            rb"\g<1>" + b"0" * 64,
            self.new["compose.yaml"],
        )
        self.assertEqual(deploy.changes(self.original, self.new), {"caddy"})
        self.new["compose.yaml"] += b"volumes: {}\n"
        with self.assertRaises(ValueError):
            deploy.deploy("a" * 64)
        self.run.assert_not_called()

    def test_사전_검증_실패시_기존_설정을_유지한다(self):
        self.new["livekit.yaml"] = b"invalid"
        self.preflight.side_effect = subprocess.CalledProcessError(1, "docker")
        with self.assertRaises(subprocess.CalledProcessError):
            deploy.deploy("d" * 64)
        self.run.assert_not_called()
        self.assertEqual(deploy.files(self.root), self.original)

    def test_연결_실패시_변경된_두_서비스를_되돌린다(self):
        self.new["livekit.yaml"] += b"\n"
        self.new["caddy.json"] += b"\n"
        self.check_connections.side_effect = [None, RuntimeError("TURN"), None]
        with (
            patch.object(deploy.time, "monotonic", side_effect=[0, 51, 52]),
            self.assertRaisesRegex(RuntimeError, "TURN"),
        ):
            deploy.deploy("f" * 64)
        self.assertEqual(deploy.files(self.root), self.original)
        self.assertEqual(
            self.run.call_args_list.count(call("systemctl", "restart", deploy.LIVEKIT)),
            2,
        )
        self.assertEqual(sum(c.args[-1] == "caddy" for c in self.run.call_args_list), 2)
