---
owner: 지호
coverage: 일부 연결
---
# 게스트와 방 인증

[연결된 책임과 안건](../../generated/dependencies.md#identity)

방을 만든 사람이 다시 들어와도 같은 사용자인지 확인한다. 계정 인증과 방 참여 권한의 수명은 다르다.

## 처리 흐름

웹에서 방을 만들기 전 게스트 세션을 확보한다. 초대받은 사람은 유효한 초대 정보 조회로 세션을 얻을 수 있다. 입장 성공 후에는 방 토큰을 사용한다. Google·이메일 로그인은 AuthController에 501 경로가 남아 있다.

## 어디까지 바꿀 수 있나

지호는 세션·토큰의 발급과 검증을 맡는다. 영민이 정하는 입장 가능 여부를 인증 코드에서 다시 판단하지 않는다. 로그인 세션과 방 토큰 오류가 서로 다른 화면으로 가므로 코드 변경은 웹 담당과 맞춘다.

## 함께 확인할 장면

만료된 방 토큰은 초대 재입장으로, 로그인 세션 오류는 로그인으로 보낸다. 다른 방 토큰으로 소켓에 접속하면 이벤트를 한 건도 주지 않는다.

## 구현과 근거

[GuestSessionController.java](../../../backend/src/main/java/com/pingpong/api/auth/GuestSessionController.java) · [RoomTokenService.java](../../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java) · [AuthController.java](../../../backend/src/main/java/com/pingpong/api/auth/AuthController.java) · [websocket-auth.md](../../api/websocket-auth.md)
