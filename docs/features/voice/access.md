---
owner: 소희
coverage: 구현 경로
---
# 복제 권한과 기본 목소리

[연결된 책임과 안건](../../generated/dependencies.md#voice-access)

통화에 사용할 음색을 결정한다. 선택한 샘플이 있어도 참여 상태·동의·권한을 충족해야 한다.

## 처리 흐름

방 토큰으로 전용 PUT을 호출한다. 통역 워커는 서버 A에서 사용 가능 여부를 확인하고 화자별 기본음 또는 복제음을 선택한다. 동의·삭제·퇴장은 일반적인 다음 발화 설정 변경과 다르게 즉시 처리한다.

[권한 확인 명세](../../api/voice-sample.md)에서 403은 퇴장 또는 AI 동의 없음이다. 복제음·기본음 합성과 워커의 원음 재송출을 막는다. 409는 복제만 쓸 수 없는 경우다. 재실·AI 동의 조건을 충족할 때 기본음을 시도할 수 있다. 실시간 원음 통화는 두 경우 모두 따로 관리한다.

## 어디까지 바꿀 수 있나

소희가 권한 확인과 기본음 규격을 맡는다. 영민의 참여자 저장·큐, 지호의 워커가 같은 기준을 써야 한다. R034 초안의 복제 필드와 실제 변경 경로를 혼용하지 않는다.

## 함께 확인할 장면

기본음 배정이 재접속으로 바뀌지 않는지 확인한다. 합성 대기 중 철회와 송출 후 철회를 따로 검사한다.

## 구현과 근거

[RoomVoiceController.java](../../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java) · [RoomVoiceSync.java](../../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceSync.java) · [voice.py](../../../ai-worker/interpretation/stages/voice.py) · [voice_clone.py](../../../ai-worker/interpretation/stages/voice_clone.py) · [bind.request.json](../../../contracts/voice/bind.request.json) · [test_voice_clone.py](../../../ai-worker/tests/test_voice_clone.py) · [voice-sample.md](../../api/voice-sample.md)
