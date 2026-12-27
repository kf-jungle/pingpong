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
        command = [arg for call in aws.call_args_list for arg in call.args[0]]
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

    def test_선택값_하나의_권한이_없어도_나머지는_원래_값을_사용한다(self, aws, execute):
        for service in ("backend", "worker"):
            rows = json.loads(response(service))["Parameters"]
            for key in PARAMETERS[service]:
                if not key.startswith("VOICE_"):
                    continue
                with self.subTest(service=service, key=key):
                    def request(args, **kwargs):
                        if f"/pingpong/dev/{service}/{key}" in args:
                            raise subprocess.CalledProcessError(1, "aws", stderr=b"AccessDeniedException")
                        found = [r for r in rows if r["Name"] in args]
                        return subprocess.CompletedProcess(args, 0, json.dumps({"Parameters": found}))

                    aws.side_effect = request
                    with contextlib.redirect_stderr(io.StringIO()) as err:
                        main([service, "run"])
                    env = execute.call_args.args[2]
                    for name in PARAMETERS[service]:
                        self.assertEqual(env[name], "" if name == key else "demo-value")
                    self.assertIn(key, err.getvalue())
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

    def test_공유_토큰은_워커와_백엔드_모두_암호화된_값만_허용한다(self, aws, execute):
        for service in ["worker", "backend"]:
            rows = json.loads(response(service))["Parameters"]
            next(r for r in rows if r["Name"].endswith("/VOICE_CLONE_WORKER_TOKEN"))["Type"] = "String"
            aws.return_value.stdout = json.dumps({"Parameters": rows}).encode()
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                main([service, "run"])
            execute.assert_not_called()

    def test_워커_설정이_열_개를_넘으면_나눠서_빠짐없이_읽는다(self, aws, execute):
        with patch.dict(PARAMETERS["worker"], {f"TEST_{i}": False for i in range(5)}):
            rows = json.loads(response("worker"))["Parameters"]

            def request(args, **kwargs):
                names = args[args.index("--names") + 1:]
                self.assertLessEqual(len(names), 10)
                found = [item for item in rows if item["Name"] in names]
                return subprocess.CompletedProcess(args, 0, json.dumps({"Parameters": found}))

            aws.side_effect = request
            main(["worker", "run"])
            self.assertEqual(aws.call_count, 2)
            env = execute.call_args.args[2]
            for key in PARAMETERS["worker"]:
                self.assertEqual(env[key], "demo-value")
