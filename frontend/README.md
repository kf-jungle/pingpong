# PingPong 웹

저장소 루트에서 `cd frontend`를 실행한 뒤 Node.js 24 이상에서 다음 명령을 쓴다.

```sh
npm ci
npm run dev
```

Vite가 출력한 로컬 주소에서 시작한다. 시안은 백엔드, 마이크, 카메라, 개인 키 없이 실행된다.

| 주소                    | 확인할 내용                                                          |
| ----------------------- | -------------------------------------------------------------------- |
| `/`                     | 로비 통화, 스크립트, 팀원 설정, 오른쪽 아래 AI                       |
| `/dev/screens`          | v1.5 기본 화면 77개와 추가 상태 66개 검색                            |
| `/screens/party-board`  | 모집 두 팀과 음성방 연결                                             |
| `/screens/channel-text` | 일반 채팅방, 답글, 채팅 채널 추가                                    |
| `/screens/code`         | 서버 코드 `7K2-M9Q`, 일회성 파티 코드 `012-345`, 오류 예시 `123-456` |
| `/dev/speech`           | 중간·최종 인식, 번역, 워커 중단·복구 모의 응답                       |
| `/dev/call`             | 실제 LiveKit 통화. 주소는 `ai-worker/scripts/dev_room.py`로 만든다   |
| `/dev/api`              | Markdown에서 읽은 검증 상태와 담당자별 검색                          |

개발 서버에서 M으로 화면 목록을 연다. F7로 AI 채팅을 열고 `/음량 Alex 70`을 보낸 다음 Alex를 우클릭해 변경된 음량을 확인한다. F8은 마이크, F9는 통역, F10은 듣기다. 자막은 헤더에서 따로 끈다. 입력창에서는 단축키를 처리하지 않는다.

## 구현 범위

통화·모집·채팅·용어집 등 주요 시연 상태는 탭 메모리에 보관한다. 새로고침하면 초기화된다. 프로필·권한·운영·오류 등 일부 화면은 예시 상태를 확인하는 용도다. 모든 버튼의 처리, 다중 접속, 실제 음성 및 AI 처리, 인증, 영구 저장은 후속 작업이다. 화면이 보이거나 모의 테스트가 통과한 것만으로 연동표에 O를 적지 않는다.

## 화면을 수정할 때

- [화면별 기준](../docs/wireframe.md)에서 ID를 찾고 `src/app/screens.ts`의 분류, `src/app/views.ts`의 화면 연결, `src/features/<기능>/`의 컴포넌트를 확인한다. 첫 화면은 바로 표시하고 다른 화면은 기능별로 불러온다.
- 공통 레이아웃은 `src/shared/layouts/`, 색상과 크기는 `src/shared/styles/theme.css`에 있다. 시안 공통 스타일의 적용 순서는 `src/shared/styles/design.css`에서 정한다.
- 로컬 상태는 `src/app/store.ts`, 화면 전환과 공통 버튼 처리는 `src/app/actions.ts`에 있다. 서버 연동 시 입력 검증과 권한의 최종 판단은 서버에서 한다.
- [API 연동표](../docs/api-integration.md)와 `src/shared/api/catalog.ts`는 같은 ID를 쓴다. 변경할 때 두 파일의 ID와 경로를 맞춘다. 검증 여부는 Markdown 한 곳에서만 수정한다.
- `src/shared/api/client.ts`에 전송 함수와 Zod 스키마를 넘긴다. `features/onboarding/invitation.ts`는 예시 전송 함수로 R025 성공·실패를 시연한다. [음성 샘플](../contracts/examples/)은 화면 개발용 임시 데이터다. 워커의 확정 계약과 연결되면 교체한다.

## 확인 명령

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

브라우저 테스트는 5195번 포트에서 앱을 실행한다. 개발 서버를 이미 켜 두었다면 같은 포트를 쓰거나 실행 중인 서버를 종료한 뒤 테스트한다.
