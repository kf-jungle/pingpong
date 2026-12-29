---
owner: 소희
coverage: 일부 연결
---
# 방 소켓과 실시간 이벤트 전달

[연결된 책임과 안건](../../generated/dependencies.md#client)

연결·인증·구독과 화면 반영을 관리한다. 이벤트를 언제 만들고 무슨 의미로 쓸지는 해당 기능에서 결정한다.

## 처리 흐름

방 연결 직후 인증 메시지를 전송한다. 인증 전에는 방 이벤트를 노출하지 않는다. 재연결 뒤 방을 다시 조회한다. 개인 소켓과 명령 응답은 방 전체 알림과 분리한다.

## 어디까지 바꿀 수 있나

소희는 연결·재연결과 이벤트 파싱을 맡는다. 참여자 변경은 영민, 통역 상태는 지호, 용어 변경은 상철에게 확인한다. 메시지 포맷 변경 시 양쪽 테스트를 맞춘다.

## 함께 확인할 장면

인증 대기 중 퇴장, 이전 방의 늦은 이벤트, 알림 누락 후 재조회 세 경우를 확인한다.

## 구현과 근거

[roomSocket.ts](../../../frontend/src/features/room/roomSocket.ts) · [roomSession.ts](../../../frontend/src/features/room/roomSession.ts) · [RoomWebSocketHandler.java](../../../backend/src/main/java/com/pingpong/api/websocket/RoomWebSocketHandler.java) · [auth.request.json](../../../contracts/websocket/auth.request.json) · [websocket-auth.md](../../api/websocket-auth.md)
