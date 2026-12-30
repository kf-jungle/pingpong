"""PR에서 바뀐 파일이 모두 백엔드와 워커 검사에 쓰이지 않는 문서인지 확인한다."""

import subprocess

# 이 폴더의 .md는 AI 프롬프트나 테스트 예시처럼 실행에 쓰일 수 있어 문서로 보지 않는다.
CODE = ("ai-worker/", "backend/", "contracts/")


def is_document(path: str) -> bool:
    return path.startswith("docs/") or (
        path.endswith(".md") and not path.startswith(CODE)
    )


def changed_files() -> list[str]:
    # PR 검사는 main과 합친 커밋에서 실행된다. 첫 번째 부모인 main과 비교하면 PR의 변경만 남는다.
    # 코드를 docs로 옮긴 것도 드러나도록 이름 변경을 삭제와 추가로 나눠 읽는다.
    output = subprocess.check_output(
        ["git", "diff", "--name-only", "-z", "--no-renames", "HEAD^1", "HEAD"]
    )
    return [path for path in output.decode().split("\0") if path]


def main() -> None:
    files = changed_files()
    docs_only = bool(files) and all(map(is_document, files))
    print(f"docs_only={str(docs_only).lower()}")


if __name__ == "__main__":
    main()
