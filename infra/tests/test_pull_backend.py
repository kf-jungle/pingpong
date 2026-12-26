"""실제 AWS·GitHub·Docker에 연결하지 않고 배포용 인증의 범위와 정리를 확인한다."""

import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from infra import pull_backend

DIGEST = "sha256:" + "a" * 64
TOKEN = "test-only-credential"


class PullTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        directory = tempfile.TemporaryDirectory
        self.patch("tempfile.TemporaryDirectory").side_effect = (
            lambda prefix, dir: directory(prefix=prefix, dir=self.root)
        )
        self.github = self.patch("http.client.HTTPSConnection")
        self.response = self.github.return_value.getresponse.return_value
        self.response.status = 200
        self.response.getheader.return_value = "read:packages"
        self.response.read.return_value = b'{"login":"test-owner"}'
        self.parameter = {"Name": pull_backend.PARAMETER, "Type": "SecureString", "Value": TOKEN}
        self.run = self.patch("subprocess.run")
        self.run.side_effect = self.command
        self.failure = None
        self.commands = []

    def patch(self, name):
        patcher = patch("infra.pull_backend." + name)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def command(self, args, **kwargs):
        self.assertTrue(kwargs["check"] and kwargs["capture_output"])
        self.assertNotIn(TOKEN, " ".join(args))
        self.assertNotIn("env", kwargs)
        if args[0] == "aws":
            self.assertEqual(args[1:3], ["ssm", "get-parameters"])
            self.assertIn("--with-decryption", args)
            self.assertIn("/pingpong/dev/deploy/GHCR_PULL_TOKEN", args)
            return subprocess.CompletedProcess(args, 0, json.dumps({"Parameters": [self.parameter]}))
        self.assertEqual(args[:2], ["docker", "--config"])
        config = Path(args[2])
        self.assertEqual(config.parent, self.root)
        self.assertEqual(config.stat().st_mode & 0o777, 0o700)
        self.commands.append(args[3])
        if args[3] == "login":
            self.assertEqual(args[4:], ["ghcr.io", "--username", "test-owner", "--password-stdin"])
            self.assertEqual(kwargs["input"], TOKEN.encode())
            (config / "config.json").write_text("test")
        else:
            self.assertTrue((config / "config.json").exists())
            self.assertNotIn("input", kwargs)
            self.assertEqual(args[3:], ["pull", "ghcr.io/kf-jungle/pingpong-backend@" + DIGEST])
        if self.failure == args[3]:
            raise subprocess.CalledProcessError(1, args, stderr=TOKEN)

    def tearDown(self):
        self.assertEqual(list(self.root.iterdir()), [])

    def test_임시_인증으로_지정한_이미지만_받는다(self):
        pull_backend.pull(DIGEST)
        self.github.assert_called_once_with("api.github.com", timeout=10)
        self.assertEqual(self.commands, ["login", "pull"])

    def test_인증_확인만_하면_이미지를_받지_않는다(self):
        pull_backend.pull(None)
        self.assertEqual(self.commands, ["login"])

    def test_평문_파라미터와_빈_토큰은_사용하지_않는다(self):
        for data in [{"Type": "String"}, {"Type": "SecureString", "Value": " "}]:
            self.parameter.update(data)
            with self.assertRaises(SystemExit):
                pull_backend.pull(DIGEST)
        self.github.assert_not_called()
        self.assertFalse(self.commands)

    def test_권한이_과하거나_만료된_토큰은_거부한다(self):
        for status, scope in [(401, ""), (200, "read:packages, repo")]:
            self.response.status = status
            self.response.getheader.return_value = scope
            with self.assertRaises(SystemExit):
                pull_backend.pull(DIGEST)
        self.assertFalse(self.commands)

    def test_인증과_다운로드_실패시_인증_파일을_지우고_오류_원문을_숨긴다(self):
        for step in ["login", "pull"]:
            self.commands.clear()
            self.failure = step
            with self.assertRaises(SystemExit) as error:
                pull_backend.pull(DIGEST)
            self.assertNotIn(TOKEN, str(error.exception))
            self.assertEqual(self.commands[-1], step)
            self.assertEqual(list(self.root.iterdir()), [])
