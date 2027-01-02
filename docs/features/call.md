# 통화와 화면 공유

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="call"></a>

## LiveKit 연결과 화자별 청취

[지호](../guide/responsibilities.md#지호) · 구현 경로

- **받음**　[E06 통화 연결 · 영민](../agreements/README.md#e06) / [V13 통역 트랙 · 영민](../agreements/README.md#v13) / [N14 음량 제어 · 소희](../agreements/README.md#n14)
- **전달**　[E05 연결 종료 · 영민](../agreements/README.md#e05) / [V01 마이크 · 지호](../agreements/README.md#v01) / [N01 비공개 호출 · 상철](../agreements/README.md#n01)
- **분담**　[V18 지호의 통화 설정과 소희의 복제 변경](../agreements/README.md#v18)
- **합의** [D2 비공개 명령](../features/permissions.md#d2)　**공동 검증** [A3 복귀](../guide/recovery.md#a3) · [C3 원음 복구](../guide/recovery.md#c3)　**정리됨** [C1 복제 설정](../guide/voice.md#c1)

원음 통화는 워커가 중단돼도 유지한다. 방 접속과 통화 접속을 구분한다. 참여자 ID와 미디어 트랙을 연결한다. 웹은 청자 전용 트랙과 화자별 실패 언어를 확인한다. 통역이 꺼졌거나 동일 언어거나 화자 언어를 모르면 원음을 사용한다. 통화 중 언어 변경, 팀원별 음량과 음소거, 원음 비율은 [PP-35 결정 기록](PP-35.md)을 따른다.

**책임과 인계**　지호는 트랙·음량·음소거·연결 복구를 정한다. 방 복귀 여부는 영민, 소켓 안내 전달은 소희의 영역이다. 통역 실패 시 같은 발화의 대체 원음을 누가 재생하는지 [재생 큐](voice.md#playback)와 확인한다.

**검증**　한 화자에 대해 영어 통역만 실패시키고 다른 언어는 유지한다. 실패한 청자의 원음과 대체 음성이 겹치지 않고 복구 후 이전 음량으로 돌아오는지 확인한다.

[liveCall.ts](../../frontend/src/features/call/liveCall.ts) · [liveCall.test.ts](../../frontend/src/features/call/liveCall.test.ts) · [listener_tracks.py](../../ai-worker/interpretation/listener_tracks.py) · [CallConnectionService.java](../../backend/src/main/java/com/pingpong/api/call/CallConnectionService.java) · [livekit-audio.md](../api/livekit-audio.md)

<a id="call-media"></a>

## 개인 통화·영상·화면 공유

[지호](../guide/responsibilities.md#지호) · 설계 중심

- **받음**　[N10 통화 초대 · 지호 DM](../agreements/README.md#n10)

기존 음성 통화 위에서 개인 통화를 요청하거나 화면을 공유한다. 시안과 API 선언만으로 구현 완료를 판단하지 않는다. DM에서 통화를 요청하고 수신자에게 알림을 전달한다. 화면 공유는 공유자의 트랙과 시청자 선택을 별도로 다룬다. 웹의 공유와 시청은 [PP-90](PP-90.md)에서 구현했고 데스크톱 앱에서 공유를 시작하는 기능은 남았다. 자막은 통역 트랙과 구분해 표시한다.

**책임과 인계**　통화 연결과 미디어, DM 참여 관계는 지호, 개인 소켓은 소희가 담당한다. 통화를 거절해도 DM 관계는 유지한다.

**검증**　두 명이 같은 DM을 보고 있을 때 수신자 한 명에게만 요청이 도착해야 한다. 화면 공유 음성은 마이크 통역 입력으로 들어가면 안 된다.

[DirectCallController.java](../../backend/src/main/java/com/pingpong/api/call/DirectCallController.java) · [screenShare.ts](../../frontend/src/features/call/screenShare.ts) · [RoomShare.tsx](../../frontend/src/features/room/RoomShare.tsx) · [SharePickScreen.tsx](../../frontend/src/features/call/SharePickScreen.tsx) · [Transcript.tsx](../../frontend/src/features/call/Transcript.tsx) · [api-integration.md](../api-integration.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
