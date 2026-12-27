# PingPong 웹

저장소 루트에서 `cd frontend`를 실행한 뒤 Node.js 24 이상에서 다음 명령을 쓴다.

```sh
npm ci
npm run dev
```

Vite가 출력한 로컬 주소에서 시작한다. 게스트 입장의 동의 이력 저장은 아래 로컬 서버가 필요하다. 다른 화면은 프론트엔드만으로 확인할 수 있다.

| 주소                    | 확인할 내용                                     |
| ----------------------- | ----------------------------------------------- |
| `/`                     | 로비 통화, 스크립트, 팀원 설정, 오른쪽 아래 AI  |
| `/dev/screens`          | v1.5 기본 화면 77개와 추가 상태 66개 검색       |
| `/screens/party-board`  | 모집 두 팀과 음성방 연결                        |
| `/screens/channel-text` | 일반 채팅방, 답글, 채팅 채널 추가               |
| `/screens/code`         | 서버 코드 `7K2-M9Q`, 개발용 시연 코드 `012-345` |
| `/dev/speech`           | 중간·최종 인식, 번역, 워커 중단·복구 모의 응답  |
| `/dev/call`             | 실제 LiveKit 통화. 주소는 `dev_room.py`로 만듦  |
| `/dev/api`              | Markdown에서 읽은 검증 상태와 담당자별 검색     |

개발 서버에서 M으로 화면 목록을 연다. F7로 AI 채팅을 열고 `/음량 Alex 70`을 보낸 다음 Alex를 우클릭해 변경된 음량을 확인한다. F8은 마이크, F9는 통역, F10은 듣기다. 자막은 헤더에서 따로 끈다. 입력창에서는 단축키를 처리하지 않는다.

## 게스트 동의 시연

루트 README의 로컬 환경 설정대로 PostgreSQL과 Redis를 준비하고, 백엔드를 다음과 같이 시작한다. 별도 Spring 프로필은 필요 없다. 배포 웹(`https://ping-pong.tech`)은 `https://api.ping-pong.tech`에 세션 쿠키를 포함해 요청한다. 다른 환경은 같은 출처의 API 프록시를 사용한다.

이전 시연 DB에 `V20261225_1500__separate_voice_use.sql`을 적용했다면 기존 이력을 유지하고 새 스키마를 사용한다. 이 경우 JDBC URL 끝에 `?currentSchema=pp13_v3`를 붙이고 `SPRING_FLYWAY_DEFAULT_SCHEMA=pp13_v3`를 함께 설정한다.

```sh
cd backend
./gradlew bootRun --args='--server.address=127.0.0.1'
```

`/screens/guest`에서 입장하면 `POST /api/v1/guest-consents`가 게스트 세션과 [동의문 버전](../contracts/examples/guest-consent-v6.json)을 연결한다. 저장 실패 시 입장하지 않는다. 설정의 개인정보와 차단 화면에서 기록 동의를 바꾸면 `PUT /api/v1/guest-consents/{entryId}/transcript`가 동일 세션의 선택을 추가한다. 실제 방 토큰은 발급하지 않는다.

동의문 변경 시 기존 버전 파일은 보존하고 새 파일과 서버 버전을 함께 갱신한다. `terms_checked`와 `ai_checked`는 개별 체크 여부고 `terms_accepted`와 `ai_processing`은 일괄 동의를 포함한 최종 선택이다. 음성방은 음소거 상태로 입장한다. 마이크 버튼이나 F8로 켤 때만 권한을 요청하고 시연에서는 즉시 장치를 해제한다. 서버 목록만 볼 때는 약관만 적용한다. 실제 서비스의 음성 처리에 이 동의를 재사용하지 않는다. 이력은 각 행이 생성된 뒤 24시간이 지나면 서버가 1분마다 정리한다. 서버가 꺼져 있으면 재시작 후 정리한다.

```sql
SELECT recorded_at, action, notice_version, terms_accepted, ai_processing, voice_sample, transcript
FROM consent_history ORDER BY seq DESC LIMIT 10;
```

## 구현 범위

통화·모집·채팅·용어집 등 주요 시연 상태는 탭 메모리에 보관한다. 새로고침하면 초기화된다. 프로필·권한·운영·오류 등 일부 화면은 예시 상태를 확인하는 용도다. 모든 버튼의 처리, 다중 접속, 실제 음성 및 AI 처리, 인증, 영구 저장은 후속 작업이다. 화면이 보이거나 모의 테스트가 통과한 것만으로 연동표에 O를 적지 않는다.

## 화면을 수정할 때

- [화면별 기준](../docs/wireframe.md)에서 ID를 찾고 `src/app/screens.ts`의 분류, `src/app/views.ts`의 화면 연결, `src/features/<기능>/`의 컴포넌트를 확인한다. 첫 화면은 바로 표시하고 다른 화면은 기능별로 불러온다.
- 공통 레이아웃은 `src/shared/layouts/`, 색상과 크기는 `src/shared/styles/theme.css`에 있다. 시안 공통 스타일의 적용 순서는 `src/shared/styles/design.css`에서 정한다.
- 로컬 상태는 `src/app/store.ts`, 화면 전환과 공통 버튼 처리는 `src/app/actions.ts`에 있다. 서버 연동 시 입력 검증과 권한의 최종 판단은 서버에서 한다.
- [API 연동표](../docs/api-integration.md)와 `src/shared/api/catalog.ts`는 같은 ID를 쓴다. 변경할 때 두 파일의 ID와 경로를 맞춘다. 검증 여부는 Markdown 한 곳에서만 수정한다.
- `src/shared/api/client.ts`에 전송 함수와 Zod 스키마를 넘긴다. `features/onboarding/invitation.ts`는 일반 초대의 R025를 호출한다. 초대 확인 후 R026에 동의와 언어를 보내며 입장에 성공하면 R029에서 해당 방 토큰을 사용한다. PP-14 서버 구현 전에는 `/screens/guest`에서 동의 저장을 시연한다. [음성 샘플](../contracts/examples/)은 화면 개발용 임시 데이터다. 워커의 확정 계약과 연결되면 교체한다.

## 확인 명령

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

브라우저 테스트는 5195번 포트에서 앱을 실행한다. 개발 서버를 이미 켜 두었다면 같은 포트를 쓰거나 실행 중인 서버를 종료한 뒤 테스트한다.
