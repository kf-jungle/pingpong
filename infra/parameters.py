"""개발 서버가 시작할 때 필요한 Parameter Store 값만 자식 프로세스에 전달한다."""

import argparse
import json
import os
import subprocess
import sys
from collections.abc import Sequence

# True인 값은 URL 안에 인증 정보가 포함될 수도 있어 SecureString을 강제한다.
PARAMETERS = {
    "backend": {
        "VOICE_SAMPLE_BUCKET": False,
        "VOICE_PROFILE_ENABLED": False,
        "VOICE_EMBEDDING_URL": False,
        "VOICE_EMBEDDING_TOKEN": True,
        "VOICE_EMBEDDING_KEY": True,
        "VOICE_CLONE_URL": False,
        "VOICE_STT_URL": False,
        "TEXT_AI_MODEL": False,
        "OPENAI_API_KEY": True,
        "YOUTUBE_API_KEY": True,
        "GOOGLE_CLIENT_ID": False,
        "GOOGLE_CLIENT_SECRET": True,
        "VOICE_CLONE_WORKER_TOKEN": True,
        "DB_URL": True,
        "DB_USERNAME": True,
        "DB_PASSWORD": True,
        "LIVEKIT_API_KEY": True,
        "LIVEKIT_API_SECRET": True,
        "REDIS_URL": True,
    },
    "worker": {
        "LIVEKIT_URL": False,
        "VOICE_CLONE_URL": False,
        "VOICE_DEFAULT_URL": False,
        "VOICE_CLONE_WORKER_TOKEN": True,
        "LIVEKIT_API_KEY": True,
        "LIVEKIT_API_SECRET": True,
        "REDIS_URL": True,
        "API_BASE_URL": False,
        "STT_PROVIDER": False,
        "STT_URL": False,
        "TRANSLATION_PROVIDER": False,
        "TRANSLATION_URL": False,
    },
}


def load_parameters(service: str, *, decrypt: bool) -> dict[str, str]:
    prefix = f"/pingpong/dev/{service}/"
    schema = PARAMETERS[service]
    # 상위 경로를 재귀 조회하면 다른 서비스의 비밀값까지 가져올 수 있다.
    command = [
        "aws",
        "--region",
        "ap-northeast-2",
        "ssm",
        "get-parameters",
        "--with-decryption" if decrypt else "--no-with-decryption",
        "--no-cli-pager",
        "--output",
        "json",
        "--names",
    ]
    clone = {"VOICE_DEFAULT_URL", "VOICE_CLONE_URL", "VOICE_CLONE_WORKER_TOKEN"}
    optional = clone | {
        "VOICE_EMBEDDING_URL", "VOICE_EMBEDDING_TOKEN", "VOICE_EMBEDDING_KEY",
        "VOICE_SAMPLE_BUCKET", "VOICE_STT_URL", "VOICE_PROFILE_ENABLED", "TEXT_AI_MODEL",
        "OPENAI_API_KEY",
        "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "YOUTUBE_API_KEY",
    }

    def read(names: set[str]) -> dict:
        # GetParameters 한 요청에는 이름을 10개까지만 보낸다.
        selected = [prefix + key for key in schema if key in names]
        rows = {}
        for start in range(0, len(selected), 10):
            batch = selected[start:start + 10]
            request = [*command, *batch]
            result = subprocess.run(request, check=True, capture_output=True, timeout=30)
            rows.update({item["Name"]: item for item in json.loads(result.stdout)["Parameters"]})
        return rows

    try:
        rows = read(set(schema))
    except subprocess.CalledProcessError as error:
        if b"AccessDenied" not in (error.stderr or b""):
            raise
        # 권한이 하나 빠져도 정상적인 워커 토큰이나 삭제용 버킷을 잃지 않는다.
        rows = read(set(schema) - optional)
        for key in sorted(optional.intersection(schema)):
            try:
                rows.update(read({key}))
            except subprocess.CalledProcessError as denied:
                if b"AccessDenied" not in (denied.stderr or b""):
                    raise
                print(f"{key} 조회 권한을 확인하세요.", file=sys.stderr)
    values = {}
    invalid = []
    for key, secret in schema.items():
        entry = rows.get(prefix + key)
        if key in optional and not entry:
            values[key] = ""
        elif not entry or not entry.get("Value"):
            invalid.append(f"{key} 누락")
        elif entry["Type"] not in (
            {"SecureString"} if secret else {"String", "SecureString"}
        ):
            invalid.append(f"{key} 유형 오류")
        else:
            values[key] = entry["Value"]
    if invalid:
        raise ValueError(", ".join(invalid))
    return values


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("service", choices=PARAMETERS)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    try:
        values = load_parameters(args.service, decrypt=bool(args.command))
    except (subprocess.SubprocessError, OSError, json.JSONDecodeError):
        parser.error(
            "AWS 조회 실패. CLI 설치, 로그인과 서버 역할의 파라미터 읽기 권한을 확인하세요."
        )
    except ValueError as exc:
        parser.error(str(exc))
    if not args.command:
        print(
            f"{args.service} 설정 {len(values)}개 확인. 복호화와 실행은 생략했습니다."
        )
        return
    os.execvpe(args.command[0], args.command, {**os.environ, **values})


if __name__ == "__main__":
    main()
