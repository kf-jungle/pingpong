"""격리된 임시 디렉터리에서 배포 순서와 실패 처리를 확인한다."""

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from infra.parameters import PARAMETERS

ROOT = Path(__file__).resolve().parents[1]
DIGEST = "sha256:" + "a" * 64
PREVIOUS = "ghcr.io/kf-jungle/pingpong-backend@sha256:" + "b" * 64
CANDIDATE = "ghcr.io/kf-jungle/pingpong-backend@" + DIGEST


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.infra = self.root / "infra"
        self.infra.mkdir()
        self.known_good = self.infra / ".last-good-backend-image"
        self.known_good.write_text(PREVIOUS + "\n")
        for filename in (
            "deploy-web.sh",
            "request-backend.sh",
            "deploy-backend.sh",
            "parameters.py",
            "compose.tls.yaml",
        ):
            shutil.copy(ROOT / filename, self.infra)
        (self.root / "certs").mkdir()
        (self.root / "certs/ap-northeast-2-bundle.pem").write_text("test")
        (self.root / "dist/assets").mkdir(parents=True)
        (self.root / "dist/index.html").write_text("test")
        (self.root / "python3.12").symlink_to(sys.executable)
        self.env = {
            "PATH": f"{self.root}:/usr/bin:/bin",
            "LOG": str(self.root / "calls"),
            "DEV_WEB_BUCKET": "pingpong-000000000000-dev-web",
            "DEV_DISTRIBUTION_ID": "E12345678",
            "DEV_BACKEND_INSTANCE_ID": "i-0123456789abcdef0",
            "PREVIOUS": PREVIOUS,
        }
        # 인증 자체는 test_pull_backend에서 검증한다. 여기서는 이미지 교체 순서를 확인한다.
        (self.infra / "pull_backend.py").write_text(
            "import os, sys\n"
            "assert 'DB_PASSWORD' not in os.environ\n"
            "with open(os.environ['LOG'], 'a') as log:\n"
            "    print('pull_backend', *sys.argv[1:], file=log)\n"
            "sys.exit(int(os.environ.get('PULL_EXIT', '0')))\n"
        )
        self.stub("flock", "exit 0")
        self.stub("sleep", "exit 0")
        self.stub(
            "aws",
            r"""
case "$*" in
  's3 cp dist/ '*) exit "${UPLOAD_EXIT:-0}" ;;
  'cloudfront create-invalidation '*) echo INV1 ;;
  'ssm send-command '*) echo CMD1 ;;
  'ssm get-command-invocation '*) echo "${STATUS:-Success}" ;;
  *'ssm get-parameters'*)
    [ -z "${MISSING:-}" ] || { echo '{"Parameters":[]}'; exit 0; }
    printf '{"Parameters":['
    sep=
    # 실제 AWS에 접근하지 않고 백엔드가 요청한 경로만 응답한다.
    for name in "$@"; do
      [[ "$name" == /pingpong/dev/backend/* ]] || continue
      printf '%s{"Name":"%s","Value":"hidden-test","Type":"SecureString"}' "$sep" "$name"
      sep=,
    done
    echo ']}' ;;
esac
""",
        )
        self.stub(
            "docker",
            r"""
case "$1" in
  ps) [ -z "${PREVIOUS:-}" ] || echo 0123456789ab ;;
  inspect) echo "$PREVIOUS" ;;
  compose)
    test "$DB_PASSWORD" = hidden-test || exit 3
    echo "image=$BACKEND_IMAGE" >> "$LOG"
    if [[ "$*" == *' up '* && "$BACKEND_IMAGE" == "$PREVIOUS" && -n "${RESTORE_EXIT:-}" ]]; then
      exit "${RESTORE_EXIT:-0}"
    fi
    if [[ "$*" == *' up '* ]]; then
      exit "${START_EXIT:-0}"
    fi ;;
esac
""",
        )

    def stub(self, name, script):
        file = self.root / name
        file.write_text(
            '#!/bin/bash\nset -eu\necho "' + name + ' $*" >> "$LOG"\n' + script
        )
        file.chmod(0o700)

    def invoke(self, script, arg, **kwargs):
        result = subprocess.run(
            ["/bin/bash", str(self.infra / script), arg],
            cwd=self.root,
            check=False,
            env={**self.env, **kwargs},
            capture_output=True,
            text=True,
            timeout=10,
        )
        log = self.root / "calls"
        calls = log.read_text() if log.exists() else ""
        self.assertNotIn("hidden-test", result.stdout + result.stderr + calls)
        return result.returncode, calls

    def test_웹은_자산과_색인_순서로_업로드하고_캐시_무효화를_기다린다(self):
        code, calls = self.invoke("deploy-web.sh", "dist")
        self.assertEqual(code, 0)
        self.assertLess(calls.index("cp dist/ "), calls.index("cp dist/index.html "))
        self.assertLess(
            calls.index("cp dist/index.html "), calls.index("create-invalidation")
        )
        self.assertIn("wait invalidation-completed", calls)
        self.assertNotIn("--delete", calls)

    def test_자산_업로드_중단시_색인을_유지한다(self):
        code, calls = self.invoke("deploy-web.sh", "dist", UPLOAD_EXIT="1")
        self.assertNotEqual(code, 0)
        self.assertNotIn("cp dist/index.html", calls)
        self.assertNotIn("cloudfront", calls)

    def test_잘못된_대상과_태그형_이미지는_실행하지_않는다(self):
        for script, arg, kwargs in [
            (
                "deploy-web.sh",
                "dist",
                {"DEV_WEB_BUCKET": "pingpong-000000000000-dev-files"},
            ),
            ("request-backend.sh", "latest", {}),
            ("deploy-backend.sh", DIGEST + "; echo invalid", {}),
        ]:
            with self.subTest(script=script):
                code, calls = self.invoke(script, arg, **kwargs)
                self.assertNotEqual(code, 0)
                self.assertEqual(calls, "")

    def test_SSM_명령의_실패가_배포_실패로_전달된다(self):
        code, calls = self.invoke("request-backend.sh", DIGEST, STATUS="Failed")
        self.assertNotEqual(code, 0)
        self.assertIn("--document-name PingPong-Dev-Deploy-Backend", calls)
        self.assertIn("ImageDigest=" + DIGEST, calls)
        self.assertIn("get-command-invocation", calls)

    def test_설정이_없으면_이미지를_교체하지_않는다(self):
        code, calls = self.invoke("deploy-backend.sh", DIGEST, MISSING="1")
        self.assertNotEqual(code, 0)
        self.assertNotIn("docker ", calls)
        self.assertEqual(self.known_good.read_text(), PREVIOUS + "\n")

    def test_기동_실패는_직전_이미지로_복귀하고_실패를_반환한다(self):
        code, calls = self.invoke("deploy-backend.sh", DIGEST, START_EXIT="1", RESTORE_EXIT="0")
        self.assertEqual(code, 1)
        self.assertEqual(calls.count(" up -d "), 2)
        self.assertTrue(calls.rstrip().endswith("image=" + PREVIOUS))
        self.assertEqual(self.known_good.read_text(), PREVIOUS + "\n")

    def test_직전_이미지까지_실패한_경우를_구별한다(self):
        code, calls = self.invoke("deploy-backend.sh", DIGEST, START_EXIT="1", RESTORE_EXIT="1")
        self.assertEqual(code, 2)
        self.assertEqual(calls.count(" up -d "), 2)
        self.assertEqual(self.known_good.read_text(), PREVIOUS + "\n")

    def test_현재_버전과_동일하면_무의미한_재배포를_피한다(self):
        self.known_good.write_text(CANDIDATE + "\n")
        code, calls = self.invoke("deploy-backend.sh", DIGEST, START_EXIT="1",
                                  PREVIOUS=CANDIDATE)
        self.assertEqual(code, 1)
        self.assertEqual(calls.count(" up -d "), 1)
        self.assertNotIn(" stop backend", calls)

    def test_첫_배포만_실패하면_재시작을_중단한다(self):
        self.known_good.unlink()
        code, calls = self.invoke(
            "deploy-backend.sh", DIGEST, PREVIOUS="", START_EXIT="1"
        )
        self.assertNotEqual(code, 0)
        self.assertIn("stop backend", calls)
        self.assertFalse(self.known_good.exists())

    def test_실패한_첫_배포_컨테이너는_다음_롤백_대상이_아니다(self):
        self.known_good.unlink()
        code, _ = self.invoke("deploy-backend.sh", DIGEST, PREVIOUS="", START_EXIT="1")
        self.assertEqual(code, 1)
        self.assertFalse(self.known_good.exists())
        (self.root / "calls").unlink()
        second_digest = "sha256:" + "c" * 64
        code, calls = self.invoke(
            "deploy-backend.sh", second_digest, PREVIOUS=CANDIDATE, START_EXIT="1", RESTORE_EXIT="0"
        )
        self.assertEqual(code, 1)
        self.assertEqual(calls.count(" up -d "), 1)
        self.assertIn("stop backend", calls)
        self.assertNotIn("image=" + CANDIDATE, calls)
        self.assertFalse(self.known_good.exists())

    def assert_backend_parameters_read_once(self, calls):
        expected = [f"/pingpong/dev/backend/{key}" for key in PARAMETERS["backend"]]
        requests = [line for line in calls.splitlines() if "ssm get-parameters" in line]
        # GetParameters는 최대 10개씩 조회한다. 복구할 때도 같은 설정을 재사용해야 한다.
        self.assertEqual(len(requests), (len(expected) + 9) // 10)
        names = []
        for request in requests:
            self.assertIn("--with-decryption", request.split())
            batch = [arg for arg in request.split() if arg.startswith("/")]
            self.assertTrue(1 <= len(batch) <= 10)
            names.extend(batch)
        self.assertCountEqual(names, expected)

    def test_설정을_한_번만_조회하고_동일_설정으로_복구한다(self):
        code, calls = self.invoke(
            "deploy-backend.sh", DIGEST, START_EXIT="1", RESTORE_EXIT="0"
        )
        self.assertEqual(code, 1, calls)
        self.assert_backend_parameters_read_once(calls)
        self.assertEqual(calls.count(" up -d "), 2)
        self.assertTrue(calls.rstrip().endswith("image=" + PREVIOUS))
        self.assertEqual(self.known_good.read_text(), PREVIOUS + "\n")

    def test_잘못된_정상_기록은_배포를_중단한다(self):
        self.known_good.write_text("latest\n")
        code, calls = self.invoke("deploy-backend.sh", DIGEST)
        self.assertNotEqual(code, 0)
        self.assertNotIn("pull_backend", calls)
        self.assertNotIn("docker ", calls)

    def test_정상_배포는_한_번만_기동한다(self):
        code, calls = self.invoke("deploy-backend.sh", DIGEST)
        self.assertEqual(code, 0, calls)
        self.assertEqual(calls.count(" up -d "), 1)
        self.assertLess(calls.index("pull_backend --digest " + DIGEST), calls.index("docker compose"))
        self.assertIn("compose.tls.yaml", calls)
        self.assertIn("--wait-timeout 120", calls)
        self.assertEqual(self.known_good.read_text(), CANDIDATE + "\n")

    def test_첫_정상_배포는_복구_기록을_생성한다(self):
        self.known_good.unlink()
        code, calls = self.invoke("deploy-backend.sh", DIGEST, PREVIOUS="")
        self.assertEqual(code, 0, calls)
        self.assertEqual(self.known_good.read_text(), CANDIDATE + "\n")
        self.assert_backend_parameters_read_once(calls)
        self.assertEqual(calls.count(" up -d "), 1)

    def test_이미지_다운로드_실패는_기존_서비스를_유지한다(self):
        code, calls = self.invoke("deploy-backend.sh", DIGEST, PULL_EXIT="1")
        self.assertNotEqual(code, 0)
        self.assertIn("pull_backend --digest " + DIGEST, calls)
        self.assertNotIn("docker compose", calls)
        self.assertEqual(self.known_good.read_text(), PREVIOUS + "\n")

    def test_지정한_서버에서_SSM_명령_성공을_확인한다(self):
        code, calls = self.invoke("request-backend.sh", DIGEST)
        self.assertEqual(code, 0, calls)
        self.assertIn("--instance-ids " + self.env["DEV_BACKEND_INSTANCE_ID"], calls)
        self.assertIn("--command-id CMD1", calls)
