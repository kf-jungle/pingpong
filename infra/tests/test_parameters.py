import contextlib
import io
import json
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
