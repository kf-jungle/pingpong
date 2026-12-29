"""고정된 백엔드 컨테이너만 읽고 허용한 이벤트만 별도 저널로 전달한다."""

import json
import subprocess

from .events import parse

if __name__ == "__main__":
    with subprocess.Popen(
        ["/usr/bin/docker", "logs", "--follow", "--tail", "0", "pingpong-dev-backend-1"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    ) as child:
        for line in child.stdout:
            event = parse("backend", line.decode(errors="replace"))
            if event:
                print("PP45 " + json.dumps(event), flush=True)
