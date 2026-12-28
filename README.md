# PingPong

서로 다른 언어를 쓰는 게이머가 각자의 모국어로 작전을 주고받는 실시간 음성 통역 서비스다.

## React 시안과 연동 진행 상황

[화면별 작업 기준](docs/wireframe.md) · [담당자별 API 연동표](docs/api-integration.md) · [프론트엔드 실행과 테스트](frontend/README.md)

프론트엔드만 먼저 실행해도 통화, 채팅, 파티 모집 흐름을 샘플 데이터로 확인할 수 있다. API와 실시간 통신의 검증 여부는 연동표에서 확인한다.

## 지금 상태: 대부분 목업

프론트엔드에는 PingPong v1.5 React 시안이 있다. 각 서비스의 목업과 설정은 개발 중이다. 각 담당자가 자유롭게 바꾸거나 지우고 새로 만들어도 된다. 단, 목업을 바꿀 때도 [협업 규칙](CONTRIBUTING.md)의 PR과 승인 기준을 따른다.

| 구분       | 대상                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| 이번 작업 범위 | `frontend`, `backend`, `ai-worker` 폴더 구분, `AGENTS.md`와 `CLAUDE.md`, 협업 규칙(`CONTRIBUTING.md`, PR·이슈 양식)                                                |
| 목업       | 세 폴더 안의 코드와 설정, 라이브러리와 버전, `compose.yaml`, `.env.example`, DB 변경 방식, 테스트 구성, `contracts/`, `docs/` |

담당자가 정한 뒤에는 이 표에서 해당 항목을 지운다.

## 폴더

| 폴더 | 내용 | 기술 |
|---|---|---|
| `frontend` | 브라우저 화면 | React, Vite, TypeScript |
| `backend` | 회원, 방, 채팅, 용어집 등 서비스 서버 (서버 A) | Spring Boot 4.2, Java 21 |
| `ai-worker` | 통화방에 들어가 통역하는 음성 AI 워커 (서버 C) | Python 3.12, LiveKit Agents |
| `contracts` | 서버끼리 주고받는 JSON 예시 | |
| `docs` | 작업 인계 문서 | |

AI 에이전트와 채팅 번역은 `ai-worker`가 아니라 `backend`에 있다. 권한 확인과 실행을 API 서버가 하기 때문이다.

데스크톱 앱은 만들 때 `desktop`에 둔다.

## 준비물 (목업 기준)

- Docker Desktop
- Node.js 24
- Java 21 (JDK)
- [uv](https://docs.astral.sh/uv/). Python 3.12는 uv가 받는다.

## 로컬에서 실행

아래 명령은 모두 저장소 루트에서 시작한다. macOS에서는 `copy` 대신 `cp`, `.\gradlew.bat` 대신 `./gradlew`를 쓴다.

**1. 환경 변수와 DB, Redis, LiveKit**

```
copy .env.example .env
docker compose up -d --wait
```

**2. API 서버** (http://localhost:8080/actuator/health 가 `UP`이면 정상)

```
cd backend
.\gradlew.bat bootRun
```

담당자별 API 명세는 http://localhost:8080/swagger-ui.html 에서 본다.

**3. 웹** (http://localhost:5173, [게스트 방 생성과 초대 입장](docs/room-entry.md))

```
cd frontend
npm ci
npm run dev
```

**4. 워커** (기본은 [STT와 번역](docs/room-contracts.md)이 가짜 응답이다. `STT_PROVIDER`와 `TRANSLATION_PROVIDER`를 `vllm`으로 바꾸면 모델 서버를 부른다)

GPU가 없으면 합성 서버를 대신할 신호음 서버를 먼저 켠다. 통역음 대신 언어마다 높이가 다른 신호음이 난다. 켜지 않으면 통역이 모두 실패해 원음만 들린다.

```
cd ai-worker
uv run python scripts/fake_speech_server.py
```

다른 터미널에서 워커를 켠다.

```
cd ai-worker
uv run --env-file ../.env python -m interpretation.worker dev
```

**5. 두 사람 통화 시험** (입장 API가 나오기 전까지 쓴다)

LiveKit, Redis, 웹, 워커를 켠 뒤 실행하면 참여자마다 주소가 하나씩 나온다. 브라우저 창 두 개로 연다. 주소는 10분 동안 쓸 수 있다.

```
cd ai-worker
uv run --env-file ../.env python scripts/dev_room.py ko en
```

같은 컴퓨터에서 열면 소리가 되돌아 들어가므로 이어폰을 쓴다. 워커를 끄면 원음이, 다시 켜면 통역음이 들린다. `ko en ja`로 만들면 가짜 응답이 없는 일본어만 실패해, 통역이 안 되는 사람만 원음으로 바뀌는 것을 볼 수 있다. 통화 중에 http://localhost:8002/mode/fail 을 열면 합성이 실패해 원음으로 바뀌고, http://localhost:8002/mode/ok 를 열면 다시 신호음이 들린다.

끄려면 `docker compose down`, DB까지 비우려면 `docker compose down -v`를 쓴다.

## PR 전에 확인

이슈, 브랜치, 커밋, PR, 리뷰 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md)를 따른다.

| 폴더 | 명령 |
|---|---|
| `frontend` | `npm run lint`, `npm test`, `npm run build` |
| `backend` | `.\gradlew.bat spotlessCheck test` (Docker가 켜져 있어야 한다) |
| `ai-worker` | `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest` |

포맷은 `npm run format`, `.\gradlew.bat spotlessApply`, `uv run ruff format .`으로 고친다.

이 저장소는 **공개**다. `.env`, API 키, 팀원 목소리 녹음을 올리지 않는다.
