import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import call, patch

from infra import release
from infra.worker import deploy


def git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo)


class WorkerDeployTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.repo = self.root / "source"
        self.repo.mkdir()
        self.previous = self.root / "ai-worker"
        self.previous.mkdir()
        current = self.root / "worker-current"
        current.symlink_to(self.previous)
        paths = patch.multiple(
            deploy,
            ROOT=self.root,
            RELEASES=self.root / "worker-releases",
            CURRENT=current,
        )
        remote = patch.object(release, "REPOSITORY", self.repo.as_uri())
        remote.start()
        self.addCleanup(remote.stop)
        paths.start()
        self.addCleanup(paths.stop)
        for name in ("prepare", "systemctl", "healthy", "time"):
            mock = patch.object(deploy, name)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)
        self.healthy.return_value = True
        git(self.repo, "init", "-q", "-b", "main")
        for filename in (
            *release.PATHS["worker"][1:],
            "ai-worker/interpretation/worker.py",
            "other",
        ):
            file = self.repo / filename
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_text("test")
        self.version = self.commit()

    def commit(self):
        git(self.repo, "add", ".")
        tree = git(self.repo, "write-tree").strip().decode()
        revision = git(
            self.repo,
            "-c",
            "user.name=Test",
            "-c",
            "user.email=ci@example.invalid",
            "commit-tree",
            tree,
            "-m",
            "test",
        )
        git(self.repo, "update-ref", "HEAD", revision.strip().decode())
        return release.digest(release.manifest(self.repo, "worker"))

    def test_검증한_소스만_배포하고_같은_버전은_재시작하지_않는다(self):
        (self.repo / "other").write_text("updated")
        self.assertEqual(self.commit(), self.version)
        deploy.deploy(self.version)
        self.assertEqual((deploy.CURRENT / deploy.ENTRY).read_text(), "test")
        self.assertFalse((deploy.CURRENT / "other").exists())
        self.systemctl.assert_has_calls(
            [call("restart", deploy.CONFIG), call("start", deploy.WORKER)]
        )
        self.systemctl.reset_mock()
        deploy.deploy(self.version)
        self.systemctl.assert_not_called()
        self.prepare.assert_called_once()

    def test_검사_후_의존성이_바뀌면_현재_워커를_유지한다(self):
        (self.repo / "ai-worker/uv.lock").write_text("updated")
        self.assertNotEqual(self.commit(), self.version)
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.version)
        self.prepare.assert_not_called()
        self.systemctl.assert_not_called()
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)

    def test_설치가_실패하면_기존_서비스를_멈추지_않는다(self):
        self.prepare.side_effect = subprocess.CalledProcessError(1, "uv")
        with self.assertRaises(subprocess.CalledProcessError):
            deploy.deploy(self.version)
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)
        self.systemctl.assert_not_called()
        self.assertEqual(list(deploy.RELEASES.iterdir()), [])

    def test_등록되지_않으면_직전_버전으로_복구하고_배포는_실패한다(self):
        deploy.deploy(self.version)
        good = deploy.CURRENT.resolve()
        (self.repo / "ai-worker" / deploy.ENTRY).write_text("broken")
        self.healthy.side_effect = [False] * 30 + [True]
        with self.assertRaisesRegex(RuntimeError, "등록"):
            deploy.deploy(self.commit())
        self.assertEqual(deploy.CURRENT.resolve(), good)
        self.assertEqual((deploy.CURRENT / deploy.ENTRY).read_text(), "test")
        self.assertEqual(self.systemctl.call_args, call("start", deploy.WORKER))
        self.assertEqual(list(deploy.RELEASES.iterdir()), [good])

    def test_첫_배포가_실패하면_실행_모듈이_없던_상태로_돌린다(self):
        self.healthy.return_value = False
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.version)
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)
        self.assertEqual(self.systemctl.call_args, call("restart", deploy.CONFIG))

    def test_임의_경로와_심볼릭_링크를_거부한다(self):
        with self.assertRaises(ValueError):
            deploy.deploy("../main")
        (self.repo / "ai-worker/interpretation/link").symlink_to("worker.py")
        with self.assertRaisesRegex(RuntimeError, "파일"):
            deploy.deploy(self.commit())
        self.systemctl.assert_not_called()


class RegistrationTests(unittest.TestCase):
    @patch("infra.worker.deploy.systemctl")
    @patch("infra.worker.deploy.http.client.HTTPConnection")
    def test_프로세스가_실행_중이어도_등록되기_전에는_성공이_아니다(
        self, http, service
    ):
        reply = http.return_value.getresponse.return_value
        reply.status = 503
        self.assertFalse(deploy.healthy())
        reply.status = 200
        reply.read.return_value = b"OK"
        self.assertTrue(deploy.healthy())
        service.assert_called_with("is-active", "--quiet", deploy.WORKER)
        http.assert_called_with("127.0.0.1", 8081, timeout=2)
        service.side_effect = subprocess.CalledProcessError(3, "systemctl")
        self.assertFalse(deploy.healthy())
