"""임시 Git 저장소에서 main과 합친 커밋으로 문서만 바꾼 PR을 구분한다."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

CHECK = Path(__file__).resolve().parents[1] / "docs_only.py"


class DocsOnlyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.git("init", "-q", "-b", "main")
        # 임시 저장소의 테스트 커밋이 개발자의 전역 훅이나 서명 설정을 사용하지 않게 한다.
        self.git("config", "core.hooksPath", ".git/hooks")
        self.git("config", "commit.gpgSign", "false")
        self.git("config", "user.name", "test")
        self.git("config", "user.email", "test@example.invalid")
        self.write(
            "backend/src/main/App.java", "class App { /* 옮겨도 같은 내용 */ }\n"
        )
        self.write("docs/guide.md", "안내\n")
        self.commit()

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True)

    def write(self, path, text="수정\n"):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "test", "--allow-empty")

    def run_check(self):
        return subprocess.run(
            [sys.executable, "-B", str(CHECK)],
            check=False,
            capture_output=True,
            text=True,
            cwd=self.root,
        )

    def pull_request(self, *paths, change=None):
        """브랜치에서 파일을 바꾸고 GitHub처럼 main과 합친 커밋에서 확인한다."""
        self.git("switch", "-qC", "topic", "main")
        for path in paths:
            self.write(path)
        if change:
            change()
        self.commit()
        # PR을 연 뒤 main에 들어온 코드는 이 PR의 변경으로 세지 않는다.
        self.git("switch", "-qC", "merged", "main")
        self.write("ai-worker/interpretation/worker.py")
        self.commit()
        self.git("merge", "-q", "--no-ff", "-m", "merge", "topic")
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def test_문서만_바꾼_PR을_찾는다(self):
        for paths in (
            ["docs/guide.md"],
            ["docs/images/화면 1.png", "docs/한글 이름.md"],
            ["README.md", "AGENTS.md", ".github/pull_request_template.md"],
            ["infra/README.md", "frontend/README.md"],
        ):
            with self.subTest(paths=paths):
                self.assertEqual(self.pull_request(*paths), "docs_only=true")

    def test_문서가_아닌_파일이_하나라도_있으면_모두_검사한다(self):
        for path in (
            "backend/src/main/App.java",
            "backend/src/main/resources/prompts/agent.md",
            "ai-worker/interpretation/prompt.md",
            "contracts/README.md",
            "contracts/examples/notice.json",
            "infra/docs_only.py",
            ".github/workflows/ci.yml",
            "compose.yaml",
        ):
            with self.subTest(path=path):
                self.assertEqual(
                    self.pull_request("docs/guide.md", path), "docs_only=false"
                )

    def test_코드를_삭제하거나_docs로_옮기면_모두_검사한다(self):
        code = "backend/src/main/App.java"
        for change in (
            lambda: self.git("rm", "-q", code),
            lambda: self.git("mv", code, "docs/App.java"),
        ):
            self.assertEqual(self.pull_request(change=change), "docs_only=false")

    def test_바뀐_파일이_없으면_모두_검사한다(self):
        self.assertEqual(self.pull_request(), "docs_only=false")

    def test_비교할_커밋이_없으면_결과를_쓰지_않고_실패한다(self):
        # 결과가 비어 있으면 워크플로가 모두 검사한다.
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")


if __name__ == "__main__":
    unittest.main()
