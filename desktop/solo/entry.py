"""설치형 앱의 로컬 실행 진입점."""

import os
import sys

if __name__ == "__main__":
    os.environ["ORT_DISABLE_TELEMETRY"] = "1"
    if sys.argv[1:2] == ["--game"]:
        from pathlib import Path

        from game import main

        main(Path(sys.argv[2]))
    elif sys.argv[1:2] == ["--check"]:
        from pathlib import Path

        from check import check

        check(Path(sys.argv[2]))
    elif sys.argv[1:2] == ["--preview"]:
        from preview import main

        main(sys.argv[2:])
    else:
        from receiver import main

        raise SystemExit(main(sys.argv[1:]))
