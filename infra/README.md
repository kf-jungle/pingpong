# 개발 환경 검사와 배포

[로컬 실행과 테스트](../README.md) · [CI 워크플로](../.github/workflows/ci.yml) · [CloudWatch 모니터링과 복구 확인](monitoring/README.md)

PR, 병합 대기열, `main` 변경 시 GitHub Actions에서 프론트엔드, 백엔드, 워커, 인프라를 각각 검사한다. CI에는 AWS 권한이 필요 없다. 웹과 서버 A 배포는 기본적으로 꺼져 있다. 각 배포를 활성화한 뒤 원본 저장소의 `main`에 푸시하면 네 검사가 모두 통과한 경우에만 [바뀐 서비스](#바뀐-서비스만-배포)를 배포한다. PR, 병합 대기열, 다른 브랜치의 수동 검사에서는 이미지를 게시하거나 AWS에 접근하지 않는다. 두 배포를 함께 켜면 서버 A의 배포가 성공해야 웹을 교체한다. 웹만 활성화한 경우에는 네 검사를 통과하면 웹을 게시한다.

문서만 바꾼 PR에서는 백엔드와 워커 검사를 건너뛴다. 건너뛴 검사는 GitHub에서 통과로 처리된다. [docs_only.py](docs_only.py)가 `main`과 비교해 바뀐 파일이 모두 `docs/` 안에 있거나 `.md`일 때만 문서로 본다. `backend/`, `ai-worker/`, `contracts/`의 `.md`는 프롬프트나 테스트 예시로 쓰일 수 있어 제외한다. 프론트엔드는 `docs/api-integration.md`를 읽는 테스트가 있어 항상 검사한다. 백엔드나 워커 검사에서 문서를 읽게 되면 이 기준도 고친다. `main`에 병합한 뒤에는 네 검사를 모두 실행한다.

## 서버 A 이미지 검사

Java 21, Docker, `!reset`을 지원하는 Docker Compose, Bash, OpenSSL이 필요하다. 저장소 루트에서 실행한다.

```sh
(cd backend && ./gradlew --no-daemon spotlessCheck test bootJar)
docker build -t pingpong-backend:local backend
bash infra/smoke.sh pingpong-backend:local
bash infra/smoke-proxy.sh
python3 -m unittest discover -s infra/tests -v
```

검사할 때마다 별도 Docker 내부 네트워크에 백엔드와 임시 PostgreSQL·Redis를 띄운다. 호스트에 포트를 열지 않는다. 백엔드의 `/actuator/health`가 `UP`인지, Redis 중단 시 HTTP 503을 반환하는지, Redis 재시작 후 백엔드를 재시작하지 않아도 `UP`으로 돌아오는지 확인한다. 검사 환경의 Redis 연결과 응답 제한 시간은 2초다. 스크립트가 끝나면 검사에 쓴 컨테이너와 볼륨을 제거한다.

백엔드를 실제로 교체하는 검사도 수행한다. 정상 이미지의 ID를 보관하고 상태 검사에 실패하는 임시 이미지를 만든다. 서버 A에서 사용하는 `rollout` 함수로 교체한 뒤, 이전 이미지 ID로 새 컨테이너가 만들어지고 Docker가 `healthy`, Spring Boot가 `UP`을 반환하는지 확인한다. 배포 실패 후 복구에 성공하면 배포 스크립트의 종료 코드는 1, 복구까지 실패하면 2다. 원격 레지스트리 인증과 실제 AWS 자격 증명은 사용하지 않는다.

## Flyway 버전과 이미지 롤백

새 마이그레이션을 병합하기 전에 `backend/src/main/resources/db/migration/`에서 가장 높은 버전을 확인한다. 예를 들어 `main`에 `V20261228_1200__room.sql`이 있다면 다음 순서로 작업한다.

1. 아직 병합하지 않았고 공용 DB에도 적용하지 않은 `V20261226_0900__chat.sql`은 `V20261228_1201__chat.sql`처럼 더 높은 고유 버전으로 바꾼다. 앞선 변경과 SQL이 호환되는지도 확인한다.
2. 이미 병합했거나 공용 DB에 적용한 파일은 이름과 내용을 유지한다. 수정할 내용은 새 버전으로 추가한다.
3. 커밋한 뒤 저장소 루트에서 `git fetch origin main`과 `python3 infra/check_migrations.py origin/main`을 실행한다. 기준 브랜치의 파일이 로컬 브랜치에 없다면 최신 `main`과 합친 결과에서 확인한다.

[인프라 검사](check_migrations.py)는 PR에서 병합 결과를 기준 브랜치와 비교한다. 병합 대기열과 `main` 푸시에서는 앞선 변경부터 순서대로 비교한다. 새 `V...__설명.sql` 버전이 기준 최댓값 이하이거나 서로 중복되면 실패한다. 기존 버전 파일의 수정과 삭제도 막는다. 반복 실행 파일(`R__`)은 검사 대상에서 제외한다.

낮은 버전이 뒤늦게 DB에 적용되면 직전 이미지가 해당 파일을 찾지 못해 Flyway 검증에서 기동이 멈출 수 있다. 누락 검증은 유지한다. 이 검사는 SQL의 하위 호환성을 보장하지 않으므로 직전 이미지가 사용하는 테이블과 열은 롤백 가능 기간에 유지한다.

## HTTPS와 WebSocket 프록시

서버 A의 [Nginx](edge/compose.yaml)는 [HTTP 설정](edge/conf/http.conf)으로 인증서 검증 요청을 처리하고 나머지 요청은 HTTPS로 전환한다. [HTTPS 설정](edge/conf/https.conf)은 `api.ping-pong.tech`의 API와 WebSocket 요청을 `127.0.0.1:8080`으로 전달한다. 루트의 204는 프록시 연결만 확인한다. 백엔드가 기동하기 전에는 API 요청에 503이 반환된다.

- `/api/v1/` 아래 요청의 경로와 쿼리를 유지한다. WebSocket은 `/ws/me`와 `/ws/rooms/{room_id}`만 연결한다. 관리 경로와 워커 내부 경로는 전달하지 않는다.
- 브라우저의 허용 출처는 `https://ping-pong.tech` 하나다. 출처 없는 요청도 서버 인증이 필요하다. 웹 인증서와 별도 API 호스트의 인증서 적용 범위를 각각 확인한다.
- 개발 초기값은 IP당 API 초당 10건과 순간 초과분 20건, WebSocket 연결 시도 초당 2건과 순간 초과분 5건이다. 연결 후 메시지는 제한 대상에 포함되지 않는다. Nginx가 거부하면 HTTP 429, JSON의 `code=TOO_MANY_REQUESTS`, `Retry-After: 1`로 응답한다. 앞단 프록시를 추가하면 신뢰할 프록시와 실제 클라이언트 IP 처리를 먼저 확정한다.
- `smoke-proxy.sh`는 별도의 통신망에서 임시 인증서와 테스트 서버를 쓴다. TLS 검증, CORS 사전 요청, 다른 출처 거부, 관리 경로 차단, WebSocket 양방향 프레임, 요청 제한과 재시도를 확인한다. 팀의 실서비스 로그인이나 통화를 검증하는 절차는 별도로 필요하다.

서버 A의 `/opt/pingpong/edge`에서 인증서 갱신과 프록시를 백엔드 배포와 별도로 관리한다. 저장소에는 현재 구성의 원본만 둔다. 서버의 `conf/active.conf`는 인증서를 설치한 뒤 적용한 `conf/https.conf`다. 개인 키나 ACME 계정 파일은 커밋하지 않는다. 프록시 설정 변경은 이미지 배포로 반영되지 않으므로 별도로 적용하고 확인한다.

```sh
cd /opt/pingpong/edge
docker compose -p pingpong-api-edge exec -T nginx nginx -t -c /etc/pingpong/active.conf
systemctl list-timers pingpong-api-renew.timer
```

## 서울 리전 Parameter Store

로컬 개발은 기존 `.env`를 사용한다. 배포 환경에서는 서버별 IAM 역할에 필요한 파라미터의 `ssm:GetParameters`만 부여한다. 고객 관리형 KMS 키라면 해당 키의 복호화 권한도 필요하다. 로컬에서 확인할 때는 팀 프로필을 명시한다.

```sh
AWS_PROFILE=pingpong python3 infra/parameters.py backend
AWS_PROFILE=pingpong python3 infra/parameters.py worker
```

검사만 하면 복호화하지 않는다. 필요한 키가 없거나 유형이 다르면 값은 출력하지 않고 실행을 중단한다.

| 경로 | SecureString | String 또는 SecureString |
|---|---|---|
| `/pingpong/dev/backend/` | DB_URL, DB_USERNAME, DB_PASSWORD, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, REDIS_URL, GOOGLE_CLIENT_SECRET(선택), OPENAI_API_KEY(선택) | GOOGLE_CLIENT_ID(선택), TEXT_AI_MODEL(선택) |
| `/pingpong/dev/worker/` | LIVEKIT_API_KEY, LIVEKIT_API_SECRET, REDIS_URL | LIVEKIT_URL, API_BASE_URL, STT_PROVIDER, STT_URL, TRANSLATION_PROVIDER, TRANSLATION_URL |

각각의 `REDIS_URL`에 백엔드용 쓰기 계정과 워커용 읽기 전용 계정을 따로 지정한다. 공개 웹 번들에는 이 설정을 넣지 않는다.

`GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`은 등록하지 않아도 배포된다. 하나라도 없으면 Google 로그인만 실패한다. 배포용 Google 클라이언트에는 `https://api.ping-pong.tech/api/v1/auth/google/callback`을 승인된 리디렉션 URI로 등록한다. 처음 추가할 때는 서버 A 역할의 읽기 권한에 두 이름을 넣고, [서버 A의 설치 파일](#서버-a-배포-준비와-장애-대응)도 갱신한 뒤 다시 배포한다. 권한이나 설치 파일이 빠져도 서버는 뜨지만 두 값이 전달되지 않는다.

`OPENAI_API_KEY`와 `TEXT_AI_MODEL`도 같다. 하나라도 없거나 모델 이름이 OpenAI의 것이 아니면 방 초안, 초대 문구, 용어 번역 미리보기만 실패한다. 처음 추가할 때 서버 A에서 할 일은 위와 같다.

이메일 인증번호는 서울 리전의 AWS SES로 보낸다. 서버 A의 역할에 `ping-pong.tech` 자격 증명에 대한 `ses:SendEmail` 권한이 필요하다. 보내는 주소는 코드의 기본값을 쓰므로 Parameter Store에 등록하지 않는다. 권한이 없으면 서버는 뜨지만 메일이 가지 않고, 로그에 `계정 메일 발송 실패`가 남는다. [이메일 로그인 설계](../docs/features/login/email.md)

## 서버 A에서 수동 실행

공개 프록시가 연결되어 있으므로 기동 전 공개 경로와 인증 적용 범위를 확인한다. [서버용 Compose](compose.backend.yaml)는 호스트의 `127.0.0.1:8080`에만 연결한다. 서버에는 Python 3.12, AWS CLI v2, Docker Compose가 필요하다. RDS의 서울 리전 CA 번들을 검증한 뒤 `/opt/pingpong/certs/ap-northeast-2-bundle.pem`에 설치한다. DB_URL은 `sslmode=verify-full`과 `sslrootcert=/run/rds/ap-northeast-2-bundle.pem`을 사용한다. DB와 캐시 연결을 준비하고, 검증한 이미지의 참조를 `BACKEND_IMAGE`에 지정한 뒤 실행한다. 아래는 로컬에 빌드한 이미지를 사용하는 예시다.

```sh
export BACKEND_IMAGE=pingpong-backend:local
python3 infra/parameters.py backend -- docker compose --env-file /dev/null \
  -f infra/compose.backend.yaml -f infra/compose.tls.yaml -p pingpong-dev up -d --wait --wait-timeout 120 backend
curl -fsS http://127.0.0.1:8080/actuator/health
```

`--` 뒤에 실행 명령을 지정하면 파라미터를 복호화해 환경 변수로 전달한다. 설정값은 파일로 저장하지 않는다. Docker 접근 권한이 있는 사용자는 컨테이너 환경 변수를 볼 수 있으므로 접근을 제한하고, `docker inspect`와 `docker compose config`의 출력을 공유하지 않는다. 값을 변경하면 실행 명령을 다시 호출해 컨테이너에 반영한다.

## 개발 배포 활성화

GitHub 저장소의 Actions Variables에 아래 값을 등록한다. 역할과 대상이 준비된 서비스만 활성화한다. CloudFront를 준비하는 동안 웹 배포를 끄고 백엔드만 활성화할 수 있다. 설정만 변경하면 실행되지 않고 다음 `main` 푸시부터 적용된다. 서버 비밀번호나 장기 AWS 키는 등록하지 않는다.

| 구분 | 필요한 변수 | 활성화 |
|---|---|---|
| 웹 | `DEV_WEB_ROLE_ARN`, `DEV_WEB_BUCKET`, `DEV_DISTRIBUTION_ID` | `DEV_WEB_ENABLED=true` |
| 서버 A | `DEV_BACKEND_ROLE_ARN`, `DEV_BACKEND_INSTANCE_ID` | `DEV_BACKEND_ENABLED=true` |

- 웹과 서버 A는 각각 지정한 역할로 [GitHub OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws)를 사용한다. 신뢰 정책은 `aud=sts.amazonaws.com`과 해당 저장소의 `main` 브랜치 subject만 허용한다. 현재 저장소의 subject는 조직과 저장소의 ID도 포함한다. 이 워크플로는 GitHub Environment를 지정하지 않는다.
- 웹 역할은 개발용 웹 버킷의 객체 업로드와 대상 배포의 무효화 생성·조회만 허용한다. S3 퍼블릭 액세스를 차단하고 CloudFront OAC를 연결한다. `index.html`은 정적 자산 업로드가 끝난 뒤 바꾼다. 직전 페이지의 파일은 지우지 않는다.
- GitHub Actions의 백엔드 배포 역할은 지정한 인스턴스와 전용 문서에만 `ssm:SendCommand`를 사용하고, `ssm:GetCommandInvocation`으로 실행 결과를 확인한다. GitHub 패키지 쓰기 권한은 이미지 게시 작업에서만 사용한다.
- 동일 실행에서 테스트한 파일과 Docker 이미지만 하루 동안 Actions 아티팩트로 보관한다. 워커는 실행 코드가 준비될 때까지 CI 검사만 수행한다.

### 바뀐 서비스만 배포

문서나 다른 서비스만 바뀐 병합으로 서버 A가 다시 뜨지 않도록 [release.py](release.py)의 `PATHS`에 적은 파일로 버전을 계산한다. GitHub Deployments의 `dev-backend`와 `dev-web`에서 최근 배포가 성공했고 버전이 같으면 건너뛴다. 이번 병합의 변경만 보지 않으므로 대기 중이던 배포가 취소돼도 다음 실행이 [남은 변경을 배포한다](media/README.md#연속-병합과-재시도).

| 서비스 | 배포하는 변경 |
|---|---|
| 서버 A | `backend/`의 실행 코드와 빌드 설정, 환경변수 이름을 정하는 `infra/parameters.py`와 `infra/compose.backend.yaml` |
| 웹 | `frontend/`, 화면이 문구를 가져다 쓰는 `contracts/` |

빌드나 실행에 쓰는 파일을 다른 곳에 추가하면 `PATHS`에도 넣는다. 빠뜨리면 그 파일이 바뀌어도 배포되지 않는다.

Parameter Store의 값만 바꾸거나 병합한 뒤에 [서버 A의 설치 파일](#서버-a-배포-준비와-장애-대응)을 갱신하면 비교로 알 수 없다. **Actions → PingPong CI → Run workflow**에서 `main`과 `backend`를 골라 서버 A를 다시 배포한다. 네 검사를 다시 통과해야 하고 백엔드가 재시작되는 동안 API가 잠시 끊긴다. 고르지 않은 웹과 워커는 푸시와 같은 기준으로 비교해, 바뀌었거나 최근 배포가 실패했을 때만 배포한다.

[수동 복구](#통합-시험-기록과-수동-복구)는 배포 기록을 바꾸지 않는다. 최근 배포가 성공으로 기록돼 있으면 문서나 다른 서비스를 병합해도 복구한 버전이 유지되고, 코드를 고치거나 되돌린 PR을 병합하면 그 코드를 배포한다. 최근 배포가 실패로 기록돼 있으면 다음 병합에서 다시 배포한다. 같은 코드를 다시 배포하려면 서버 A는 위 수동 실행을, 웹은 [S3에서 해당 버전을 복사](#s3에서-웹-복구)한다.

### 서버 A 배포 준비와 장애 대응

1. 관리자가 `/opt/pingpong/infra`에 같은 커밋의 `deploy-backend.sh`, [`pull_backend.py`](pull_backend.py), `parameters.py`, `compose.backend.yaml`, `compose.tls.yaml`을 설치한다. root만 파일을 쓸 수 있게 하고 셸 스크립트에 실행 권한을 준다. 배포 전 파일의 체크섬을 검토한 커밋과 대조한다. 서버에 `flock`, 최신 SSM Agent와 위 CA 번들이 필요하다.
2. 관리자가 [전용 문서](ssm-deploy-backend.yaml)를 서울 리전에 `PingPong-Dev-Deploy-Backend`라는 이름으로 등록한다. 문서에는 이미지의 SHA-256 다이제스트 하나만 전달한다. 배포 역할에 임의 셸 실행 권한을 주지 않는다.
3. 서버 A에서 아래 인증 검사와 `python3.12 parameters.py backend`를 실행한다. 필수 파라미터와 읽기 권한, DB와 Redis 연결을 확인한 뒤 배포를 활성화한다. 백엔드는 로컬 주소에서만 수신한다.
4. 검증한 이미지 다운로드 또는 앱 설정 조회가 실패하면 기존 컨테이너는 그대로 유지한다. 다운로드 후 앱 설정을 한 번만 복호화·검증하고, 새 이미지 기동과 실패 시 복구에 동일한 환경 변수로 전달한다. 설정값을 파일에 저장하지 않으며 GHCR 인증 프로세스와 분리한다.
5. 정상 기동을 확인한 이미지 참조만 `/opt/pingpong/infra/.last-good-backend-image`에 배포 락 안에서 원자적으로 기록한다. 스크립트를 갱신하더라도 이 기록을 보존한다. 새 이미지가 정상 기동하지 않으면 기록된 직전 정상 이미지를 다시 실행하고 워크플로에 실패를 보고한다. 기록이 없으면 중지된 컨테이너가 있더라도 복구 대상으로 사용하지 않고 실패한 새 컨테이너를 중지한다. 잘못된 기록은 배포를 중단한다. DB 마이그레이션과 과거 설정값은 되돌리지 않는다. 이전 버전과 호환되는 스키마 변경만 자동으로 배포한다.
6. 문제가 발생하면 해당 활성화 변수를 `false`로 바꾸고 진행 중인 SSM 명령의 결과를 확인한다. 코드를 수정하거나 되돌린 뒤 새 PR로 검증한다.

### 서버 A의 GHCR 읽기 인증

- 시크릿 담당자가 백엔드 패키지를 읽을 수 있는 GitHub 계정으로 `read:packages`만 선택한 [클래식 토큰](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)을 발급해 `/pingpong/dev/deploy/GHCR_PULL_TOKEN`에 `SecureString`으로 저장한다. 서버 A의 EC2 역할에 이 경로의 `ssm:GetParameters` 권한을 부여한다.
- 서버 A의 `/opt/pingpong/infra`에서 `python3.12 -I pull_backend.py --check-login`으로 GitHub 계정과 토큰 권한, Docker 로그인을 확인한다. 이 검사는 이미지를 다운로드하거나 컨테이너를 교체하지 않는다.
- 배포할 때마다 서버 A가 토큰을 다시 읽어 Docker의 표준 입력으로 전달한다. 인증 정보는 `/run`의 임시 디렉터리에만 두고 다운로드 성공·실패 후 삭제한다. 앱 컨테이너에는 전달하지 않는다.
- 첫 게시 후에는 Actions와 서버 A의 이미지 다이제스트가 일치하는지 확인한다. 로그인 성공 후 다운로드가 거부되면 해당 버전의 게시 여부와 토큰 소유 계정의 패키지 읽기 권한을 확인한다.

### 통합 시험 기록과 수동 복구

- 성공한 실행마다 Actions 실행 링크, 커밋 SHA, GHCR 다이제스트, 직전 정상 다이제스트, SSM 명령 ID를 내부 배포 기록에 남긴다. SSM 명령 출력의 배포 대상과 복구 대상을 대조하되 설정값이나 원본 로그는 공유하지 않는다.
- 백엔드를 수동 복구하려면 승인된 배포 권한으로 동일 서버와 전용 문서에 직전 정상 다이제스트를 전달한다. 아래 명령에는 저장소 루트에서 검증한 직전 값만 사용한다.
- 백엔드 이미지 복구는 웹이나 DB 마이그레이션을 되돌리지 않는다.

```sh
bash infra/request-backend.sh "$PREVIOUS_DIGEST"
```

### S3에서 웹 복구

웹 버킷은 S3 버전 관리를 사용한다. 배포가 정상임을 확인할 때마다 커밋 SHA와 `index.html`의 현재 `VersionId`를 함께 기록한다. Actions의 `dev-web` 아티팩트는 하루만 보관하므로 이후에는 [S3의 이전 버전을 복사](https://docs.aws.amazon.com/AmazonS3/latest/userguide/RestoringPreviousVersions.html)해 복구한다.

복구 담당자의 AWS CLI 프로필에 필요한 권한은 다음과 같다.

| 대상 | 권한 |
|---|---|
| 웹 버킷 | `s3:GetBucketVersioning`, `s3:ListBucketVersions` |
| 복구할 웹 파일 | `s3:GetObject`, `s3:GetObjectVersion`, `s3:PutObject` |
| 웹 배포 | `cloudfront:CreateInvalidation`, `cloudfront:GetInvalidation` |

1. 진행 중인 웹 배포가 없는지 확인한다. `DEV_WEB_BUCKET`이 `DEV_DISTRIBUTION_ID`로 지정한 CloudFront 배포의 원본 버킷인지 확인한다.
2. 아래 명령으로 버전 관리 상태가 `Enabled`인지 확인한다. 목록의 시각과 배포 기록을 대조해 정상 버전을 고른다. 처음 배포했거나 이전 버전이 만료돼 정상 버전이 없으면 복사를 중단한다.

```sh
aws s3api get-bucket-versioning --bucket "$DEV_WEB_BUCKET" --query Status --output text
aws s3api list-object-versions --bucket "$DEV_WEB_BUCKET" --prefix index.html \
  --query "Versions[?Key=='index.html'].[LastModified,VersionId,IsLatest]" --output table
```

3. 선택한 HTML이 참조하는 JS·CSS가 남아 있는지 확인한다. 같은 경로에 덮어쓴 정적 파일도 되돌려야 한다면 해당 배포 시점의 버전을 먼저 복구하고 그 경로도 캐시에서 무효화한다. 정상 빌드 전체를 보관 중이라면 압축을 푼 디렉터리로 `bash infra/deploy-web.sh "$PREVIOUS_WEB_DIRECTORY"`를 실행해 아래 단계를 대신할 수 있다.
4. 다음 명령에 정상 버전 ID를 입력한다. 현재 객체를 삭제하지 않고 같은 키에 복사하여 새 버전을 만든다. 복사 중 대상이 바뀌어 409 또는 412가 발생하면 배포 상태와 버전 목록을 다시 확인한다.

```sh
(
  set -eu
  bucket=${DEV_WEB_BUCKET:?}
  distribution=${DEV_DISTRIBUTION_ID:?}
  printf '%s\n' "$bucket" | grep -Eq '^pingpong-[0-9]{12}-dev-web$'
  test "$(aws s3api get-bucket-versioning --bucket "$bucket" --query Status --output text)" = Enabled
  etag=$(aws s3api head-object --bucket "$bucket" --key index.html --query ETag --output text)
  printf '복원할 index.html VersionId > '
  read -r version
  test -n "$version"
  aws s3api copy-object --bucket "$bucket" --key index.html --if-match "$etag" \
    --copy-source "$bucket/index.html?versionId=$version" --query VersionId --output text
  id=$(aws cloudfront create-invalidation --distribution-id "$distribution" \
    --paths / /index.html --query Invalidation.Id --output text)
  aws cloudfront wait invalidation-completed --distribution-id "$distribution" --id "$id"
)
```

5. 출력된 새 버전 ID를 기록하고 `/`와 `/index.html`이 정상 빌드의 JS·CSS를 불러오는지 확인한다. 복사 후 캐시 무효화만 실패했다면 복사를 반복하지 말고 무효화 상태를 확인한 뒤 해당 단계만 재시도한다.

복구 후 서로 다른 네트워크의 두 PC에서 동일 버전의 HTTPS 웹과 API 응답, CORS, WebSocket 연결, 마이크 권한, 로그인 및 방 입장을 다시 확인한다. 시험 시각과 각 결과를 기록한다.
