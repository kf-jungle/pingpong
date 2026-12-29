---
owner: 영민
coverage: 설계 중심
---
# 친구 관계·차단과 DM

[연결된 책임과 안건](../../generated/dependencies.md#social)

친구 요청·응답·삭제, 재초대, 차단, 개인·그룹 DM의 참여 관계를 관리한다.

## 처리 흐름

DM 참여자가 확정되면 공통 메시지 전송과 개인 통화가 이 대화방을 참조한다. 차단·숨김·대화방 퇴장을 같은 상태로 두지 않는다.

## 어디까지 바꿀 수 있나

영민은 관계와 접근 가능 여부를 관리한다. 소희의 메시지 전송, 지호의 개인 통화 요청에 동일한 관계 검사를 제공한다.

## 함께 확인할 장면

차단 뒤 새 초대·메시지·통화 요청이 동일한 정책을 따르는지 확인한다. DM 숨김으로 상대의 기록이 함께 사라지지 않아야 한다.

## 구현과 근거

[FriendController.java](../../../backend/src/main/java/com/pingpong/api/friend/FriendController.java) · [BlockController.java](../../../backend/src/main/java/com/pingpong/api/friend/BlockController.java) · [DmController.java](../../../backend/src/main/java/com/pingpong/api/dm/DmController.java) · [room-friend-dm-file.md](../../api/p0/room-friend-dm-file.md)
