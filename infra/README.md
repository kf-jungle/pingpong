# 개발 환경 검사

[로컬 실행과 테스트](../README.md) · [CI 워크플로](../.github/workflows/ci.yml)

PR과 `main` 변경 시 GitHub Actions에서 프론트엔드, 백엔드, 워커, 인프라를 각각 검사한다. CI에는 AWS 권한이 필요 없다. 이미지를 레지스트리에 올리거나 서버에 배포하는 단계는 없다.

## 서버 A 이미지 검사

Java 21, Docker, `!reset`을 지원하는 Docker Compose, Bash, OpenSSL이 필요하다. 저장소 루트에서 실행한다.

```sh
(cd backend && ./gradlew --no-daemon spotlessCheck test bootJar)
docker build -t pingpong-backend:local backend
bash infra/smoke.sh pingpong-backend:local
python3 -m unittest discover -s infra/tests -v
```

검사할 때마다 별도 Docker 내부 네트워크에 백엔드와 임시 PostgreSQL·Redis를 띄운다. 호스트에 포트를 열지 않는다. 백엔드의 `/actuator/health`가 `UP`인지, Redis 중단 시 HTTP 503을 반환하는지, Redis 재시작 후 백엔드를 재시작하지 않아도 `UP`으로 돌아오는지 확인한다. Redis 연결과 응답 제한 시간은 이 검사에서만 2초로 설정한다. 스크립트가 끝나면 검사에 쓴 컨테이너와 볼륨을 제거한다.

## 서울 리전 Parameter Store

로컬 개발은 기존 `.env`를 사용한다. 배포 환경에서는 서버별 IAM 역할에 필요한 파라미터의 `ssm:GetParameters`만 부여한다. 고객 관리형 KMS 키라면 해당 키의 복호화 권한도 필요하다. 로컬에서 확인할 때는 팀 프로필을 명시한다.

```sh
AWS_PROFILE=pingpong python3 infra/parameters.py backend
AWS_PROFILE=pingpong python3 infra/parameters.py worker
```

검사만 하면 복호화하지 않는다. 필요한 키가 없거나 유형이 다르면 값은 출력하지 않고 실행을 중단한다.

| 경로 | SecureString | String 또는 SecureString |
|---|---|---|
| `/pingpong/dev/backend/` | DB_URL, DB_USERNAME, DB_PASSWORD, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, REDIS_URL | |
| `/pingpong/dev/worker/` | LIVEKIT_API_KEY, LIVEKIT_API_SECRET, REDIS_URL | LIVEKIT_URL, API_BASE_URL, STT_PROVIDER, STT_URL, TRANSLATION_PROVIDER, TRANSLATION_URL |

각각의 `REDIS_URL`에 백엔드용 쓰기 계정과 워커용 읽기 전용 계정을 따로 지정한다. 공개 웹 번들에는 이 설정을 넣지 않는다.

## 서버 A에서 실행

인증을 구현하기 전에는 백엔드를 공개하지 않는다. [서버용 Compose](compose.backend.yaml)는 호스트의 `127.0.0.1:8080`에만 연결한다. 서버에는 Python 3.10 이상, AWS CLI v2, Docker Compose가 필요하다. DB와 캐시 연결을 준비하고, 검증한 이미지의 참조를 `BACKEND_IMAGE`에 지정한 뒤 실행한다. 아래는 로컬에 빌드한 이미지를 사용하는 예시다.

```sh
export BACKEND_IMAGE=pingpong-backend:local
python3 infra/parameters.py backend -- docker compose --env-file /dev/null \
  -f infra/compose.backend.yaml -p pingpong-dev up -d --wait --wait-timeout 120 backend
curl -fsS http://127.0.0.1:8080/actuator/health
```

`--` 뒤에 실행 명령을 지정하면 파라미터를 복호화해 환경 변수로 전달한다. 설정값은 파일로 저장하지 않는다. Docker 접근 권한이 있는 사용자는 컨테이너 환경 변수를 볼 수 있으므로 접근을 제한하고, `docker inspect`와 `docker compose config`의 출력을 공유하지 않는다. 값을 변경하면 실행 명령을 다시 호출해 컨테이너에 반영한다.
