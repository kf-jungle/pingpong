import contextlib
import io
import json
import subprocess
import unittest
from unittest.mock import patch

from infra.parameters import PARAMETERS, main


def response(service: str) -> bytes:
    return json.dumps(
        {
            "Parameters": [
                {
                    "Name": f"/pingpong/dev/{service}/{key}",
                    "Type": "SecureString" if secret else "String",
                    "Value": "demo-value",
                }
                for key, secret in PARAMETERS[service].items()
            ]
        }
    ).encode()


@patch("infra.parameters.os.execvpe")
@patch("infra.parameters.subprocess.run")
class ParameterTests(unittest.TestCase):
    def test_워커_검사에서는_다른_서비스를_조회하거나_복호화하지_않는다(
        self, aws, execute
    ):
        aws.return_value.stdout = response("worker")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["worker"])
        command = aws.call_args.args[0]
        self.assertIn("--no-with-decryption", command)
        self.assertIn("/pingpong/dev/worker/REDIS_URL", command)
        self.assertNotIn("backend", " ".join(command))
        self.assertNotIn("demo-value", out.getvalue())
        execute.assert_not_called()

    def test_백엔드는_환경_변수로만_설정을_전달한다(self, aws, execute):
        aws.return_value.stdout = response("backend")
        main(["backend", "--", "java", "-jar", "app.jar"])
        self.assertIn("--with-decryption", aws.call_args.args[0])
        program, command, env = execute.call_args.args
        self.assertEqual(program, "java")
        self.assertEqual(command, ["java", "-jar", "app.jar"])
        self.assertEqual(env["DB_PASSWORD"], "demo-value")

    def test_목소리_버킷_미설정시_백엔드는_기동한다(self, aws, execute):
        data = json.loads(response("backend"))
        data["Parameters"] = [
            item for item in data["Parameters"] if not item["Name"].endswith("/VOICE_SAMPLE_BUCKET")
        ]
        aws.return_value.stdout = json.dumps(data).encode()
        main(["backend", "java"])
        self.assertEqual(execute.call_args.args[2]["VOICE_SAMPLE_BUCKET"], "")

    def test_버킷_조회_권한을_아직_받지_못하면_필수값으로만_재시도한다(self, aws, execute):
        denied = subprocess.CalledProcessError(1, "aws", stderr=b"AccessDeniedException")
        data = json.loads(response("backend"))
        data["Parameters"] = [
            row for row in data["Parameters"] if not row["Name"].endswith("/VOICE_SAMPLE_BUCKET")
        ]
        aws.side_effect = [denied, denied, subprocess.CompletedProcess("aws", 0, json.dumps(data))]
        with contextlib.redirect_stderr(io.StringIO()) as err:
            main(["backend", "java"])
        self.assertNotIn("VOICE_SAMPLE_BUCKET", " ".join(aws.call_args.args[0]))
        self.assertEqual(execute.call_args.args[2]["VOICE_SAMPLE_BUCKET"], "")
        self.assertIn("VOICE_SAMPLE_BUCKET", err.getvalue())
        self.assertNotIn("demo-value", err.getvalue())

    def test_필수값_조회도_거절되면_배포를_중단한다(self, aws, execute):
        aws.side_effect = subprocess.CalledProcessError(1, "aws", stderr=b"AccessDeniedException")
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            main(["backend", "java"])
        execute.assert_not_called()

    def test_필수값_누락과_평문_비밀번호는_실행을_막고_값을_출력하지_않는다(
        self, aws, execute
    ):
        data = json.loads(response("backend"))
        data["Parameters"].pop()
        next(item for item in data["Parameters"] if item["Name"].endswith("/DB_PASSWORD"))["Type"] = "String"
        aws.return_value.stdout = json.dumps(data).encode()
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit):
            main(["backend", "java"])
        self.assertIn("REDIS_URL 누락", err.getvalue())
        self.assertIn("DB_PASSWORD 유형 오류", err.getvalue())
        self.assertNotIn("demo-value", err.getvalue())
        execute.assert_not_called()

    def test_복제_권한이_없어도_등록한_버킷은_계속_사용한다(self, aws, execute):
        denied = subprocess.CalledProcessError(1, "aws", stderr=b"AccessDeniedException")
        rows = json.loads(response("backend"))["Parameters"]
        data = {"Parameters": [r for r in rows if "VOICE_CLONE" not in r["Name"]]}
        aws.side_effect = [denied, subprocess.CompletedProcess("aws", 0, json.dumps(data))]
        with contextlib.redirect_stderr(io.StringIO()):
            main(["backend", "java"])
        env = execute.call_args.args[2]
        self.assertEqual(env["VOICE_SAMPLE_BUCKET"], "demo-value")
        self.assertEqual(env["VOICE_CLONE_URL"], "")
        self.assertEqual(env["VOICE_CLONE_WORKER_TOKEN"], "")
        self.assertIn("/pingpong/dev/backend/VOICE_SAMPLE_BUCKET", aws.call_args.args[0])

    def test_공유_토큰은_워커와_백엔드_모두_암호화된_값만_허용한다(self, aws, execute):
        for service in ["worker", "backend"]:
            rows = json.loads(response(service))["Parameters"]
            next(r for r in rows if r["Name"].endswith("/VOICE_CLONE_WORKER_TOKEN"))["Type"] = "String"
            aws.return_value.stdout = json.dumps({"Parameters": rows}).encode()
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                main([service, "run"])
            execute.assert_not_called()
