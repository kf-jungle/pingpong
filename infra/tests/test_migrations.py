"""임시 Git 저장소에서 PR과 병합 대기열의 Flyway 버전 검사를 실행한다."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

CHECK = Path(__file__).resolve().parents[1] / "check_migrations.py"


class MigrationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.directory = self.root / "backend/src/main/resources/db/migration"
        self.directory.mkdir(parents=True)
        self.git("init", "-q")
        # 임시 저장소의 테스트 커밋이 개발자의 전역 훅이나 서명 설정을 사용하지 않게 한다.
        self.git("config", "core.hooksPath", ".git/hooks")
        self.git("config", "commit.gpgSign", "false")
        self.git("config", "user.name", "test")
        self.git("config", "user.email", "test@example.invalid")
        self.empty = self.commit(".gitkeep")
        self.base = self.commit("V20261228_1200__room.sql")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def commit(self, *names):
        for name in names:
            (self.directory / name).write_text("SELECT 1;\n")
        self.git("add", ".")
        self.git("commit", "-qm", "test")
        return self.git("rev-parse", "HEAD")

    def check(self, *args):
        return subprocess.run(
            [sys.executable, str(CHECK), self.base, *args],
            capture_output=True,
            text=True,
            cwd=self.root,
        )

    def test_첫_버전부터_추가할_수_있다(self):
        self.base = self.empty
        result = self.check("--each")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_버전이_잘못된_파일은_건너뛰지_않는다(self):
        self.commit("V20261229_missing_separator.sql")
        self.assertIn("버전 파일 이름", self.check().stderr)

    def test_뒤늦게_들어온_낮은_버전에_두_파일을_표시한다(self):
        self.commit("V20261226_1200__late.sql")
        result = self.check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("V20261228_1200__room.sql", result.stderr)
        self.assertIn("V20261226_1200__late.sql", result.stderr)

    def test_표기가_달라도_기준과_같은_버전을_거부한다(self):
        self.commit("V20261228.01200.0__duplicate.sql")
        self.assertIn("보다 높아야", self.check().stderr)

    def test_신규_버전끼리_중복되면_실패한다(self):
        self.commit("V20261229_0900__a.sql", "V20261229.900__b.sql")
        self.assertIn("같은 Flyway 버전", self.check().stderr)

    def test_기존_버전의_수정과_삭제를_거부한다(self):
        path = self.directory / "V20261228_1200__room.sql"
        path.write_text("SELECT 2;\n")
        self.commit()
        self.assertIn("변경하거나 삭제", self.check().stderr)
        path.unlink()
        self.commit("V20261229_1200__room.sql")
        self.assertIn("변경하거나 삭제", self.check().stderr)

    def test_PR은_최종_결과를_대기열은_병합_순서를_검사한다(self):
        self.commit("V20261230_0900__first.sql")
        self.commit("V20261229_0900__second.sql")
        # 한 PR의 신규 파일은 함께 적용되지만 별개 PR이면 두 번째가 뒤늦게 들어온다.
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("V20261230_0900__first.sql", self.check("--each").stderr)

    def test_숫자_순으로_비교하고_반복_마이그레이션은_제외한다(self):
        self.commit("V20261229_9__a.sql")
        self.commit("V20261229_10__b.sql", "R__view.sql")
        result = self.check("--each")
        self.assertEqual(result.returncode, 0, result.stderr)
