---
owner: 영민
coverage: 구현 경로
---
# 방 복귀와 퇴장

[연결된 책임과 안건](../../generated/dependencies.md#room-recovery)

자리를 유지할지, 입장을 복원할지, 퇴장을 확정할지 결정한다.

## 처리 흐름

통화만 종료하면 방은 유지한다. 새로고침 후에는 기존 세션의 방을 조회하고 복귀를 요청한다. 사람의 LiveKit 연결이 끊기면 재연결 대기를 처리한다. 명시적 퇴장은 별도로 확정한다.

## 어디까지 바꿀 수 있나

영민은 방 참여 수명과 복귀 응답을 다룬다. 지호의 웹훅이 입장 행을 다시 만들지 않는다. 소희의 소켓 재인증과 미디어 연결 성공은 별개다.

## 함께 확인할 장면

복귀 직후 이전 탭의 종료 이벤트를 늦게 보낸다. 새 연결까지 퇴장하지 않는지, 청자에게 옛 큐를 재생하지 않는지 확인한다.

## 구현과 근거

[RoomRecoveryService.java](../../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryService.java) · [RoomPresence.java](../../../backend/src/main/java/com/pingpong/api/room/RoomPresence.java) · [LiveKitWebhookController.java](../../../backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java) · [resume.response.json](../../../contracts/room/resume.response.json) · [recovery.md](../../guide/recovery.md)
