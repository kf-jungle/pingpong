# 방 만들기와 입장·복귀

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="identity"></a>

## 게스트와 방 인증

[지호](../guide/responsibilities.md#지호) · 일부 연결

- **받음**　[E02 토큰 발급 · 영민](../agreements/README.md#e02) / [N09 프로필 파일 · 영민](../agreements/README.md#n09)
- **전달**　[E03 소켓 인증 · 소희](../agreements/README.md#e03)
- **문서 정리** [A2 인증](../guide/entry.md#a2)

방을 만든 사람이 다시 들어와도 같은 사용자인지 확인한다. 계정 인증과 방 참여 권한의 수명은 다르다. 웹에서 방을 만들기 전 게스트 세션을 확보한다. 초대받은 사람은 유효한 초대 정보 조회로 세션을 얻을 수 있다. 입장 성공 후에는 방 토큰을 사용한다. Google 로그인은 서버 세션으로 로그인을 유지하고, 처음 온 사람은 가입 화면을 거친다. 방에 참여 중인 브라우저는 방에서 나온 뒤 로그인한다. 로그아웃하면 그 기기에서 참여 중인 방에서도 나간다. 이메일로 가입하면 인증번호로 주인을 확인한다. 비밀번호를 바꾸면 다른 기기를 로그아웃하고 방에서도 내보낸다. [Google 로그인 설계](login/design.md)와 [이메일 로그인 설계](login/email.md)에 결정 이력이 있다.

**책임과 인계**　지호는 세션·토큰의 발급과 검증을 맡는다. 영민이 정하는 입장 가능 여부를 인증 코드에서 다시 판단하지 않는다. 로그인 세션과 방 토큰 오류가 서로 다른 화면으로 가므로 코드 변경은 웹 담당과 맞춘다.

**검증**　만료된 방 토큰은 초대 재입장으로, 로그인 세션 오류는 로그인으로 보낸다. 다른 방 토큰으로 소켓에 접속하면 이벤트를 한 건도 주지 않는다. 회원의 세션 ID가 바뀐 뒤에도 같은 방으로 복귀한다.

[GuestSessionController.java](../../backend/src/main/java/com/pingpong/api/auth/GuestSessionController.java) · [RoomTokenService.java](../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java) · [AuthController.java](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java) · [websocket-auth.md](../api/websocket-auth.md)

<a id="onboarding"></a>

## 동의와 입장 전 설정

[소희](../guide/responsibilities.md#소희) · 구현 경로

- **받음**　[E09 설정 진입 · 상철](../agreements/README.md#e09)
- **전달**　[E01 입장 설정 · 영민](../agreements/README.md#e01)
- **합의** [A1 철회 경합](../guide/entry.md#a1)

참여자가 말할 언어와 들을 언어를 고르고 마이크를 확인한다. AI 처리 동의와 목소리 등록 동의를 분리한다. 필수 약관과 AI 처리 동의를 검사한다. 샘플 사용·대화 기록은 선택이다. 설정을 입장 요청에 넘기고 기존 입장자의 동의 변경은 별도 경로로 보낸다. 회원이 계정에서 AI 처리 동의를 끄면 참여 중인 방에서 나가고, 다시 켤 때까지 입장할 수 없다. 계정 동의를 저장하는 방식은 [담당자 확인을 기다리고 있다](login/design.md#open-items).

**책임과 인계**　소희가 마이크 테스트와 설정 안내를 주도한다. 방 정원·입장 저장은 영민에게 맡긴다. 동의 철회가 진행 중 합성에 미치는 영향은 [복제 권한](voice.md#voice-access)에서 본다.

**검증**　샘플을 건너뛰어도 기본음으로 입장한다. 필수 AI 동의가 빠졌을 때는 입장이 거절되어야 한다. 통화 중 필수 동의 해제 정책은 입장 조건과 분리해 확인한다.

[useMicrophone.ts](../../frontend/src/features/onboarding/useMicrophone.ts) · [consent.ts](../../frontend/src/features/onboarding/consent.ts) · [RoomConsentService.java](../../backend/src/main/java/com/pingpong/api/consent/RoomConsentService.java) · [EntryConsentTests.java](../../backend/src/test/java/com/pingpong/api/room/EntryConsentTests.java) · [README.md](../api/README.md)

<a id="room"></a>

## 파티방 생성과 참여자 관리

[영민](../guide/responsibilities.md#영민) · 일부 연결

- **받음**　[E01 입장 설정 · 소희](../agreements/README.md#e01) / [N02 권한 조회 · 상철](../agreements/README.md#n02) / [N04 방 입장 · 상철](../agreements/README.md#n04)
- **전달**　[E02 토큰 발급 · 지호](../agreements/README.md#e02) / [E06 통화 연결 · 지호](../agreements/README.md#e06) / [E07 방 설정 · 지호](../agreements/README.md#e07) / [E08 복제 동의 · 소희](../agreements/README.md#e08) / [V17 용어집 버전 · 상철](../agreements/README.md#v17)
- **합의** [A1 철회 경합](../guide/entry.md#a1) · [B3 용어 적용](../guide/terms.md#b3) · [D2 비공개 명령](../features/permissions.md#d2)　**문서 정리** [A2 인증](../guide/entry.md#a2)

방과 초대를 만들고 입장할 자리를 확정한다. 공개 파티 검색과 내보내기는 각 API의 연동 근거를 별도로 확인한다. 방 생성과 초대 입장은 정원·동의·중복 요청을 확인하고 참여자를 저장한다. 연결 응답이 유실되면 같은 요청 ID로 재시도한다. 초대 링크와 숫자 코드는 별개로 관리한다. 회원이 입장하면 고른 언어를 계정에 저장한다. 회원이 다른 기기에서 참여 중이면 새 입장을 거절하고 그 사실을 알린다.

**책임과 인계**　영민은 방 규칙과 참여자 저장을 맡고 토큰 발급은 지호의 함수를 쓴다. 입력 코드의 앞자리 0, 토큰 응답, 요청 ID의 재사용 범위는 웹과 맞춘다. [복귀와 퇴장](#room-recovery)은 별도로 본다.

**검증**　마지막 자리에 두 사용자가 동시에 입장하면 한 사람만 참여한다. 그 사람의 응답이 유실돼도 재시도 때문에 자리가 더 늘지 않는다.

[PartyRoomService.java](../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java) · [RoomRepository.java](../../backend/src/main/java/com/pingpong/api/room/RoomRepository.java) · [invite-join.request.json](../../contracts/room/invite-join.request.json) · [RoomEntryTests.java](../../backend/src/test/java/com/pingpong/api/room/RoomEntryTests.java) · [room-entry.md](../room-entry.md)

<a id="room-recovery"></a>

## 방 복귀와 퇴장

[영민](../guide/responsibilities.md#영민) · 구현 경로

- **받음**　[E05 연결 종료 · 지호](../agreements/README.md#e05)
- **전달**　[E04 복귀 상태 · 소희](../agreements/README.md#e04)
- **공동 검증** [A3 복귀](../guide/recovery.md#a3)

자리를 유지할지, 입장을 복원할지, 퇴장을 확정할지 결정한다. 통화만 종료하면 방은 유지한다. 새로고침 후에는 기존 세션의 방을 조회하고 복귀를 요청한다. 사람의 LiveKit 연결이 끊기면 재연결 대기를 처리한다. 명시적 퇴장은 별도로 확정한다.

**책임과 인계**　영민은 방 참여 수명과 복귀 응답을 다룬다. 지호의 웹훅이 입장 행을 다시 만들지 않는다. 소희의 소켓 재인증과 미디어 연결 성공은 별개다.

**검증**　복귀 직후 이전 탭의 종료 이벤트를 늦게 보낸다. 새 연결까지 퇴장하지 않는지, 청자에게 옛 큐를 재생하지 않는지 확인한다.

[RoomRecoveryService.java](../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryService.java) · [RoomPresence.java](../../backend/src/main/java/com/pingpong/api/room/RoomPresence.java) · [LiveKitWebhookController.java](../../backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java) · [resume.response.json](../../contracts/room/resume.response.json) · [recovery.md](../guide/recovery.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
