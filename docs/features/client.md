# 화면과 실시간 상태

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="client-shell"></a>

## 웹 공통 구조와 화면 진입

[상철](../guide/responsibilities.md#상철) · 일부 연결

- **전달**　[E09 설정 진입 · 소희](../agreements/README.md#e09)

여러 기능이 같은 화면 틀과 라우팅을 사용하도록 연결한다. 개발용 화면과 배포 사용자의 진입 경로를 구분한다. 게스트 화면과 방 화면을 오갈 때 통화 연결을 유지한다. 개인 환경 설정 API는 계정과 맞추고 알림·단축키·데스크톱 동작은 앱 담당과 맞춘다.

**책임과 인계**　상철은 공통 화면과 React 구조를 정한다. 영역별 상태를 공용 컴포넌트에서 다시 저장하지 않는다. 로그인·프로필 변경은 지호와 연결한다.

**검증**　설정 화면으로 이동했다 돌아와도 같은 통화가 유지되고 개발용 참여자가 배포 빌드에 보이지 않아야 한다.

[웹_실행](../../frontend/README.md) · [CurrentRoom.tsx](../../frontend/src/features/room/CurrentRoom.tsx) · [AccountSettingController.java](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java) · [wireframe.md](../wireframe.md)

<a id="client"></a>

## 방 소켓과 실시간 이벤트 전달

[소희](../guide/responsibilities.md#소희) · 일부 연결

- **받음**　[E03 소켓 인증 · 지호](../agreements/README.md#e03) / [E04 복귀 상태 · 영민](../agreements/README.md#e04) / [V06 용어 갱신 · 상철](../agreements/README.md#v06) / [V14 통역 상태 · 지호](../agreements/README.md#v14) / [N03 개인 응답 · 상철](../agreements/README.md#n03)
- **합의** [B3 용어 적용](../guide/terms.md#b3) · [D2 비공개 명령](../features/permissions.md#d2)　**공동 검증** [A3 복귀](../guide/recovery.md#a3) · [C3 원음 복구](../guide/recovery.md#c3)　**문서 정리** [A2 인증](../guide/entry.md#a2)

연결·인증·구독과 화면 반영을 관리한다. 이벤트를 언제 만들고 무슨 의미로 쓸지는 해당 기능에서 결정한다. 방 연결 직후 인증 메시지를 전송한다. 인증 전에는 방 이벤트를 노출하지 않는다. 재연결 뒤 방을 다시 조회한다. 개인 소켓과 명령 응답은 방 전체 알림과 분리한다.

**책임과 인계**　소희는 연결·재연결과 이벤트 파싱을 맡는다. 참여자 변경은 영민, 통역 상태는 지호, 용어 변경은 상철에게 확인한다. 메시지 포맷 변경 시 양쪽 테스트를 맞춘다.

**검증**　인증 대기 중 퇴장, 이전 방의 늦은 이벤트, 알림 누락 후 재조회 세 경우를 확인한다.

- **기존 테스트**　[이전 연결 응답](../../frontend/src/features/room/roomSession.test.tsx#L455) · [교체된 참여자의 늦은 퇴장](../../frontend/src/features/room/roomSession.test.tsx#L1266)
- **별도 재현**　새 소켓을 연결한 뒤 [이전 소켓의 종료 콜백](../../frontend/src/features/room/roomSocket.ts#L212)을 실행한다. 새 구독이 유지되고 재연결이 중복되지 않아야 한다.
- **서버 측 A3**　지호와 영민은 [퇴장 확정 지연](../../backend/src/test/java/com/pingpong/api/room/RoomSessionContractTests.java#L147)과 [웹훅 순서 역전](../../backend/src/test/java/com/pingpong/api/room/RoomSessionContractTests.java#L161)에서 참여 상태와 토큰을 확인한다.

[roomSocket.ts](../../frontend/src/features/room/roomSocket.ts) · [roomSession.ts](../../frontend/src/features/room/roomSession.ts) · [RoomWebSocketHandler.java](../../backend/src/main/java/com/pingpong/api/websocket/RoomWebSocketHandler.java) · [auth.request.json](../../contracts/websocket/auth.request.json) · [websocket-auth.md](../api/websocket-auth.md)

<a id="client-desktop"></a>

## 데스크톱과 오버레이

[웹·앱 파티 통화 설계 이력 (PP-40)](PP-40.md)
[게임 오버레이 설계 이력 (PP-83)](PP-83.md)
[외부 음성 채팅 수신 설계 이력 (PP-165)](PP-165.md)

[키를 누르는 동안만 말하기 (PP-86)](PP-86.md) · [화면과 단축키 설정 (PP-92)](PP-92.md)

[소희](../guide/responsibilities.md#소희) · 설계 중심

- **전달**　[N14 음량 제어 · 지호](../agreements/README.md#n14)

게임을 벗어나지 않고 상태를 확인하고 단축키로 통화를 조절하는 경로다. 데스크톱 시안과 실제 앱 배포를 구분한다. 단축키·장치 변경을 기존 통화 제어와 연결한다. 오버레이는 방 상태를 다시 만들지 않고 필요한 표시 정보만 받아야 한다.

**책임과 인계**　소희는 앱과 창 동작을 주도한다. 음량 함수는 지호, 명령 결과는 상철의 처리 경로를 사용한다. 비공개 명령이 들리는 범위는 [D2](permissions.md#d2)를 따른다.

**검증**　화면 전환·단축키 반복 입력이 중복 명령으로 실행되지 않는지 확인한다. 오버레이가 닫혀도 통화가 유지되어야 한다.

[DesktopScreen.tsx](../../frontend/src/features/call/DesktopScreen.tsx) · [OverlayScreen.tsx](../../frontend/src/features/call/OverlayScreen.tsx) · [SetKeysScreen.tsx](../../frontend/src/features/settings/SetKeysScreen.tsx) · [wireframe.md](../wireframe.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
