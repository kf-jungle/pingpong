---
owner: 상철
coverage: 설계 중심
---
# 상시 서버와 채널

[연결된 책임과 안건](../../generated/dependencies.md#server)

카테고리·채널·서버 초대·탐색을 관리한다. 서버 초대만으로 파티방 입장을 확정하지 않는다.

## 처리 흐름

텍스트 채널은 메시지를 담을 채널을 제공한다. 음성 채널은 기존 방 입장 절차를 사용한다. 채널 컨트롤러의 여러 요청은 아직 501이다.

## 어디까지 바꿀 수 있나

상철이 채널 구성과 서버 탐색을 설계한다. 멤버 권한 검사와 방 입장은 영민, 메시지 전송은 소희, 통화 토큰은 지호의 경로를 사용한다.

## 함께 확인할 장면

읽기 전용 채널에는 멤버가 쓰지 못한다. 채널 권한을 잃은 뒤 기존 초대만으로 음성 채널에 들어가지 못한다.

## 구현과 근거

[ServerChannelController.java](../../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java) · [ServerInviteController.java](../../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java) · [glossary-server-translation.md](../../api/p0/glossary-server-translation.md)
