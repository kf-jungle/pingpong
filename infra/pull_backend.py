"""서버 A에서만 배포 토큰을 읽고, 이미지 다운로드가 끝나면 Docker 인증을 지운다."""

import argparse
import http.client
import json
import re
import subprocess
import tempfile

PARAMETER = "/pingpong/dev/deploy/GHCR_PULL_TOKEN"
REPOSITORY = "ghcr.io/kf-jungle/pingpong-backend"


def read_token():
    result = subprocess.run(
        [
            "aws", "ssm", "get-parameters", "--region", "ap-northeast-2",
            "--names", PARAMETER, "--with-decryption", "--output", "json", "--no-cli-pager",
        ],
        capture_output=True, check=True, timeout=20,
    )
    (item,) = json.loads(result.stdout)["Parameters"]
    if item["Name"] != PARAMETER or item["Type"] != "SecureString":
        raise ValueError
    token = item["Value"].strip()
    if not token or not token.isascii() or any(c.isspace() for c in token):
        raise ValueError
    return token


def github_login(token):
    # 토큰을 교체해도 계정 이름을 별도로 설정할 필요가 없다. 리다이렉트는 따르지 않는다.
    connection = http.client.HTTPSConnection("api.github.com", timeout=10)
    try:
        connection.request("GET", "/user", headers={
            "Authorization": "Bearer " + token,
            "User-Agent": "PingPong-backend-deploy",
        })
        response = connection.getresponse()
        if response.status != 200 or response.getheader("X-OAuth-Scopes", "").strip() != "read:packages":
            raise ValueError
        login = json.loads(response.read())["login"]
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9-]*", login):
            raise ValueError
        return login
    finally:
        connection.close()


def pull(digest):
    stage = "배포용 Parameter Store 조회"
    try:
        token = read_token()
        stage = "GitHub 계정과 read:packages 권한 확인"
        login = github_login(token)
        stage = "GHCR 로그인"
        # 서버 A의 /run은 tmpfs다. 기본 Docker 설정과 백엔드 환경에 토큰을 남기지 않는다.
        with tempfile.TemporaryDirectory(prefix="pingpong-ghcr-", dir="/run") as config:
            docker = ["docker", "--config", config]
            subprocess.run(
                [*docker, "login", "ghcr.io", "--username", login, "--password-stdin"],
                input=token.encode(), capture_output=True, timeout=30, check=True,
            )
            if digest is not None:
                stage = "백엔드 이미지 다운로드"
                subprocess.run(
                    [*docker, "pull", f"{REPOSITORY}@{digest}"],
                    capture_output=True, timeout=120, check=True,
                )
    except (OSError, subprocess.SubprocessError, http.client.HTTPException, ValueError, KeyError, TypeError):
        # 외부 명령의 출력과 예외에는 인증 정보가 포함될 수 있다.
        raise SystemExit(f"{stage} 실패. 기존 서비스는 유지합니다.") from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check-login", action="store_true", help="이미지를 받지 않고 인증만 확인")
    group.add_argument("--digest", help="배포 대상 이미지의 SHA-256 다이제스트")
    args = parser.parse_args()
    if args.digest is not None and not re.fullmatch(r"sha256:[a-f0-9]{64}", args.digest):
        parser.error("이미지 다이제스트를 확인하세요.")
    pull(args.digest)
    if args.check_login:
        print("GHCR 로그인 확인 완료")
