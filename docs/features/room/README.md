---
owner: 영민
coverage: 일부 연결
---
# 파티방 생성과 참여자 관리

[연결된 책임과 안건](../../generated/dependencies.md#room)

방과 초대를 만들고 입장할 자리를 확정한다. 공개 파티 검색과 내보내기는 각 API의 연동 근거를 별도로 확인한다.

## 처리 흐름

방 생성과 초대 입장은 정원·동의·중복 요청을 확인하고 참여자를 저장한다. 연결 응답이 유실되면 같은 요청 ID로 재시도한다. 초대 링크와 숫자 코드는 별개로 관리한다.

## 어디까지 바꿀 수 있나

영민은 방 규칙과 참여자 저장을 맡고 토큰 발급은 지호의 함수를 쓴다. 입력 코드의 앞자리 0, 토큰 응답, 요청 ID의 재사용 범위는 웹과 맞춘다. [복귀와 퇴장](recovery.md)은 별도로 본다.

## 함께 확인할 장면

마지막 자리에 두 사용자가 동시에 입장하면 한 사람만 참여한다. 그 사람의 응답이 유실돼도 재시도 때문에 자리가 더 늘지 않는다.

## 구현과 근거

[PartyRoomService.java](../../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java) · [RoomRepository.java](../../../backend/src/main/java/com/pingpong/api/room/RoomRepository.java) · [invite-join.request.json](../../../contracts/room/invite-join.request.json) · [RoomEntryTests.java](../../../backend/src/test/java/com/pingpong/api/room/RoomEntryTests.java) · [room-entry.md](../../room-entry.md)
