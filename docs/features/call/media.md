---
owner: 지호
coverage: 설계 중심
---
# 개인 통화·영상·화면 공유

[연결된 책임과 안건](../../generated/dependencies.md#call-media)

기존 음성 통화 위에서 개인 통화를 요청하거나 화면을 공유한다. 시안과 API 선언만으로 구현 완료를 판단하지 않는다.

## 처리 흐름

DM에서 통화를 요청하고 수신자에게 알림을 전달한다. 화면 공유는 공유자의 트랙과 시청자 선택을 별도로 다룬다. 자막은 통역 트랙과 구분해 표시한다.

## 어디까지 바꿀 수 있나

통화 연결과 미디어는 지호, DM 참여 관계는 영민, 개인 소켓은 소희가 담당한다. 통화를 거절해도 DM 관계는 유지한다.

## 함께 확인할 장면

두 명이 같은 DM을 보고 있을 때 수신자 한 명에게만 요청이 도착해야 한다. 화면 공유 음성은 마이크 통역 입력으로 들어가면 안 된다.

## 구현과 근거

[DirectCallController.java](../../../backend/src/main/java/com/pingpong/api/call/DirectCallController.java) · [SharePickScreen.tsx](../../../frontend/src/features/call/SharePickScreen.tsx) · [Transcript.tsx](../../../frontend/src/features/call/Transcript.tsx) · [api-integration.md](../../api-integration.md)
