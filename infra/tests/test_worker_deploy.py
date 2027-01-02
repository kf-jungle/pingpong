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
        self.loader = Path("infra/parameters.py")
        (self.previous / "infra").mkdir()
        (self.previous / self.loader).write_text("previous")
        (self.root / "infra").mkdir()
        self.active_loader = self.root / self.loader
        current = self.root / "worker-current"
        current.symlink_to(self.previous)
        self.active_loader.symlink_to(current / self.loader)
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
        for name in ("prepare", "check_settings", "systemctl", "healthy", "time"):
            mock = patch.object(deploy, name)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)
        self.healthy.return_value = True
        # 개발 PC에서 실행 중인 워커의 통화 여부가 결과를 바꾸지 않게 한다.
        in_call = patch.object(deploy, "in_call", return_value=False)
        in_call.start()
        self.addCleanup(in_call.stop)
        git(self.repo, "init", "-q", "-b", "main")
        for filename in (
            *release.PATHS["worker"][1:],
            "ai-worker/interpretation/worker.py",
            "other",
        ):
            file = self.repo / filename
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_text("test")
        (self.repo / self.loader).write_text("loader")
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
        self.check_settings.assert_called_once_with(deploy.CURRENT.resolve())

    def test_로더만_변경해도_새_버전으로_교체한다(self):
        deploy.deploy(self.version)
        self.assertEqual(self.active_loader.read_text(), "loader")
        (self.repo / self.loader).write_text("next")
        new = self.commit()
        self.assertNotEqual(new, self.version)
        deploy.deploy(new)
        self.assertEqual(self.active_loader.read_text(), "next")
        self.assertEqual(self.prepare.call_count, 2)

    def test_기존_서버의_로더_연결_누락은_서비스_중지_전에_거절한다(self):
        self.active_loader.unlink()
        self.active_loader.write_text("unmanaged")
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.version)
        self.assertEqual(self.active_loader.read_text(), "unmanaged")
        self.systemctl.assert_not_called()

    def test_로더가_누락되거나_링크이면_기존_워커를_유지한다(self):
        loader = self.repo / self.loader
        loader.unlink()
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.commit())
        loader.symlink_to("../other")
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.commit())
        self.assertEqual(self.active_loader.read_text(), "previous")
        self.prepare.assert_not_called()
        self.systemctl.assert_not_called()

    def test_검사_후_의존성이_바뀌면_현재_워커를_유지한다(self):
        (self.repo / "ai-worker/uv.lock").write_text("updated")
        self.assertNotEqual(self.commit(), self.version)
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.version)
        self.prepare.assert_not_called()
        self.systemctl.assert_not_called()
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)

    def test_설정_검사_실패_시_기존_워커와_로더를_그대로_유지한다(self):
        for error in (
            subprocess.CalledProcessError(1, "worker"),
            subprocess.TimeoutExpired("worker", 60),
            RuntimeError("설정"),
        ):
            with self.subTest(error=error):
                self.check_settings.side_effect = error
                with self.assertRaises(type(error)):
                    deploy.deploy(self.version)
                self.systemctl.assert_not_called()
                self.assertEqual(deploy.CURRENT.resolve(), self.previous)
                self.assertEqual(self.active_loader.read_text(), "previous")
                self.assertEqual(list(deploy.RELEASES.iterdir()), [])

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
        (self.repo / self.loader).write_text("broken")
        self.healthy.side_effect = [False] * 30 + [True]
        with self.assertRaisesRegex(RuntimeError, "등록"):
            deploy.deploy(self.commit())
        self.assertEqual(deploy.CURRENT.resolve(), good)
        self.assertEqual(self.active_loader.read_text(), "loader")
        self.assertEqual((deploy.CURRENT / deploy.ENTRY).read_text(), "test")
        self.assertEqual(self.systemctl.call_args, call("start", deploy.WORKER))
        self.assertEqual(list(deploy.RELEASES.iterdir()), [good])

    def test_복구_중_중지_실패에도_다음_기동은_이전_로더로_돌린다(self):
        self.healthy.return_value = False
        stops = []

        def stop_twice(*args):
            if args == ("stop", deploy.WORKER):
                stops.append(args)
                if len(stops) == 2:
                    raise subprocess.TimeoutExpired("systemctl", 75)

        self.systemctl.side_effect = stop_twice
        with self.assertRaises(subprocess.TimeoutExpired):
            deploy.deploy(self.version)
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)
        self.assertEqual(self.active_loader.read_text(), "previous")
        [candidate] = deploy.RELEASES.iterdir()
        self.assertEqual((candidate / self.loader).read_text(), "loader")

    def test_첫_배포가_실패하면_실행_모듈이_없던_상태로_돌린다(self):
        self.healthy.return_value = False
        with self.assertRaises(RuntimeError):
            deploy.deploy(self.version)
        self.assertEqual(deploy.CURRENT.resolve(), self.previous)
        self.assertEqual(self.systemctl.call_args, call("restart", deploy.CONFIG))
        self.assertEqual(self.active_loader.read_text(), "previous")

    def test_임의_경로와_심볼릭_링크를_거부한다(self):
        with self.assertRaises(ValueError):
            deploy.deploy("../main")
        (self.repo / "ai-worker/interpretation/link").symlink_to("worker.py")
        with self.assertRaisesRegex(RuntimeError, "파일"):
            deploy.deploy(self.commit())
        self.systemctl.assert_not_called()


class WorkerSettingsTests(unittest.TestCase):
    @patch("infra.worker.deploy.subprocess.run")
    def test_후보_계정과_경로로_조회와_실제_설정_검사를_마친다(self, run):
        candidate = Path("/opt/pingpong/worker-releases/candidate")
        run.return_value.stdout = b"OK\n"
        deploy.check_settings(candidate)
        lookup, check = run.call_args_list
        self.assertEqual(
            lookup.args[0],
            [
                "/usr/sbin/runuser",
                "-u",
                "ppworker",
                "--",
                "/usr/bin/python3.12",
                "-I",
                "-B",
                candidate / "infra/parameters.py",
                "worker",
            ],
        )
        self.assertEqual(check.args[0][: len(lookup.args[0])], lookup.args[0])
        self.assertIn(candidate / ".venv/bin/python", check.args[0])
        self.assertIn("load_settings()", check.args[0][-1])
        self.assertEqual(lookup.kwargs["stdout"], subprocess.DEVNULL)
        self.assertEqual(check.kwargs["stdout"], subprocess.PIPE)
        for invocation in (lookup, check):
            self.assertEqual(invocation.kwargs["cwd"], candidate)
            self.assertEqual(set(invocation.kwargs["env"]), {"PATH"})
            self.assertEqual(invocation.kwargs["stderr"], subprocess.DEVNULL)
            self.assertTrue(invocation.kwargs["check"])
            self.assertGreater(invocation.kwargs["timeout"], 0)

    @patch("infra.worker.deploy.subprocess.run")
    def test_자식이_실행되지_않으면_로더가_정상_종료해도_거절한다(self, run):
        run.return_value.stdout = b""
        with self.assertRaisesRegex(RuntimeError, "설정 검사"):
            deploy.check_settings(Path("/candidate"))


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
