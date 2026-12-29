---
owner: 상철
coverage: 설계 중심
---
# 메시지와 초대 문구 번역

[연결된 책임과 안건](../../generated/dependencies.md#messaging-translation)

저장된 메시지 또는 초대 문구를 사용자가 선택한 언어로 바꾼다. 실시간 음성 워커와 처리 경로가 다르다.

## 처리 흐름

메시지 조회 권한과 대상 언어를 확인한 뒤 번역 결과를 원문 메시지와 연결하는 설계다. 초대 문구는 방의 원래 링크를 보존한다.

## 어디까지 바꿀 수 있나

문맥과 용어 사용은 상철이 결정한다. 원문의 수정·삭제와 표시 상태는 소희, 초대 유효성은 영민이 맡는다.

## 함께 확인할 장면

번역을 기다리는 동안 원문이 수정되거나 삭제되면 오래된 결과가 새 원문에 붙지 않아야 한다. 초대 코드의 앞자리 0을 보존한다.

## 구현과 근거

[MessageTranslationController.java](../../../backend/src/main/java/com/pingpong/api/translation/MessageTranslationController.java) · [RoomDraftController.java](../../../backend/src/main/java/com/pingpong/api/agent/RoomDraftController.java) · [rest.md](../../api/rest.md)
