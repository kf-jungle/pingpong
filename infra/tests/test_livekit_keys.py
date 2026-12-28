import json
import stat
import tempfile
import unittest
from importlib import import_module
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

loader = import_module("infra.media.load-livekit-keys")


class LiveKitKeyTests(unittest.TestCase):
    def setUp(self):
        prefix = loader.ARN_PREFIX.replace("<AWS_ACCOUNT_ID>", "0" * 12)
        account = patch.object(loader, "ARN_PREFIX", prefix)
        account.start()
        self.addCleanup(account.stop)
        self.rows = [
            {"Name": name, "ARN": prefix + name, "Type": "SecureString", "Value": value}
            for name, value in zip(loader.NAMES, ("test-only", "x" * 32))
        ]

    def read(self):
        with patch.object(loader.subprocess, "run") as aws:
            aws.return_value.stdout = json.dumps({"Parameters": self.rows})
            pair = loader.read_pair()
            self.assertEqual(aws.call_args.args[0][-2:], list(loader.NAMES))
            return pair

    def test_응답_순서와_관계없이_두_키만_읽는다(self):
        self.rows.reverse()
        self.assertEqual(self.read(), {"test-only": "x" * 32})

    def test_계정이나_유형이_다르거나_키가_불완전하면_거부한다(self):
        key, secret = self.rows
        for rows in (
            [key],
            [key, key],
            [key, dict(secret, ARN="other")],
            [key, dict(secret, Type="String")],
            [key, dict(secret, Value="short")],
            [dict(key, Value="devkey"), secret],
        ):
            with self.subTest(rows=rows):
                self.rows = rows
                with self.assertRaises(ValueError):
                    self.read()

    def test_완성된_파일만_노출하고_실행_중인_키를_바꾸지_않는다(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "livekit.keys"
            with patch.object(loader, "TARGET", path):
                pair = self.read()
                loader.publish(pair)
                info = path.stat()
                self.assertEqual(stat.S_IMODE(info.st_mode), 0o600)
                self.assertEqual(list(Path(tmp).iterdir()), [path])
                root_file = SimpleNamespace(st_mode=info.st_mode, st_uid=0)
                with patch.object(Path, "lstat", return_value=root_file):
                    loader.publish(pair)
                    with self.assertRaises(ValueError):
                        loader.publish({"new": "y" * 32})
                self.assertEqual(path.stat().st_ino, info.st_ino)
                self.assertEqual(json.loads(path.read_bytes()), pair)

    def test_기존_파일이_심볼릭_링크면_거부한다(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "livekit.keys"
            path.symlink_to("missing")
            with (
                patch.object(loader, "TARGET", path),
                self.assertRaises(PermissionError),
            ):
                loader.publish(self.read())
