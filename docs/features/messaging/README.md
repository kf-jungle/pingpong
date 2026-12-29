---
owner: 소희
coverage: 설계 중심
---
# 채널과 DM의 공통 메시지

[연결된 책임과 안건](../../generated/dependencies.md#messaging)

전송·수정·삭제·답장·스레드·반응·고정·멘션을 한 전송 경로로 설계한다. 메시지 API의 501 응답을 실제 전송으로 세지 않는다.

## 처리 흐름

채널 또는 DM이 대화 공간을 제공한다. 권한 검사를 거쳐 메시지 ID를 발급하고 수신자에게 알린다. 검색·예약·알림·채팅 필터도 같은 식별자를 사용하도록 검토한다.

## 어디까지 바꿀 수 있나

소희는 공통 메시지와 알림을 맡는다. 영민의 파일 권한을 호출하고 상철의 번역을 표시한다. DM과 채널에서 전송 로직을 각각 만들지 않는다.

## 함께 확인할 장면

응답 유실 후 재요청과 실시간 수신이 겹쳐도 한 번만 표시한다. 번역 실패를 원문 전송 실패로 보여주지 않는다.

## 구현과 근거

[MessageController.java](../../../backend/src/main/java/com/pingpong/api/chat/MessageController.java) · [MessageReactionController.java](../../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java) · [NotificationSettingController.java](../../../backend/src/main/java/com/pingpong/api/notification/NotificationSettingController.java) · [consent-voice-message.md](../../api/p0/consent-voice-message.md)
