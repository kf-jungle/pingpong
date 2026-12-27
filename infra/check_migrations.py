"""병합할 코드의 Flyway 버전을 기준 커밋의 마이그레이션과 비교한다."""

import argparse
import re
import subprocess
from pathlib import PurePosixPath

DIRECTORY = "backend/src/main/resources/db/migration/"
VERSIONED = re.compile(r"V([0-9]+(?:[._][0-9]+)*)__.+\.sql")


def version(path):
    match = VERSIONED.fullmatch(PurePosixPath(path).name)
    if not match:
        raise ValueError(f"버전 파일 이름을 확인하세요. 예: V20261228_1200__create_room.sql ({path})")
    # Flyway는 점과 밑줄을 구분자로 쓰고 숫자로 비교한다. 1.2와 1_02_0은 같다.
    parts = [int(part) for part in match[1].replace("_", ".").split(".")]
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def migrations(ref):
    tree = subprocess.check_output(["git", "ls-tree", "-rz", ref, "--", DIRECTORY])
    files = {}
    for entry in tree.decode().split("\0"):
        if entry:
            info, path = entry.split("\t", 1)
            name = PurePosixPath(path).name
            if name.startswith("V") and name.endswith(".sql"):
                files[path] = info.split()[2]
    return files


def check(previous, current):
    for path, blob in previous.items():
        if current.get(path) != blob:
            raise ValueError(f"병합된 파일은 변경하거나 삭제할 수 없습니다. 새 파일을 추가하세요. ({path})")

    latest = max(previous, key=version, default=None)
    added = {}
    for path in sorted(current.keys() - previous.keys()):
        number = version(path)
        if latest and number <= version(latest):
            raise ValueError(f"{path}의 버전이 기준 파일 {latest}보다 높아야 합니다.")
        if number in added:
            raise ValueError(f"같은 Flyway 버전을 두 번 사용했습니다. {added[number]}, {path}")
        added[number] = path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", help="병합 전 기준 커밋")
    parser.add_argument("--each", action="store_true", help="대기열에서 앞선 병합도 순서대로 검사")
    args = parser.parse_args()
    refs = ["HEAD"]
    if args.each:
        # 여러 PR이 한 번에 들어오면 앞선 PR이 추가한 버전도 다음 PR의 기준이 된다.
        refs = subprocess.check_output(
            ["git", "rev-list", "--first-parent", "--reverse", f"{args.base}..HEAD"], text=True
        ).splitlines()
    previous = migrations(args.base)
    for ref in refs:
        current = migrations(ref)
        try:
            check(previous, current)
        except ValueError as error:
            raise SystemExit(f"Flyway 검사 실패 ({ref}): {error}") from None
        previous = current
    print("Flyway 마이그레이션 버전 검사 통과")


if __name__ == "__main__":
    main()
