---
owner: 지호
coverage: 구현 경로
---
# LiveKit 연결과 화자별 청취

[연결된 책임과 안건](../../generated/dependencies.md#call)

원음 통화는 워커가 중단돼도 유지한다. 방 접속과 통화 접속을 구분한다.

## 처리 흐름

참여자 ID와 미디어 트랙을 연결한다. 웹은 청자 전용 트랙과 화자별 실패 언어를 확인한다. 통역이 꺼졌거나 동일 언어거나 화자 언어를 모르면 원음을 사용한다.

## 어디까지 바꿀 수 있나

지호는 트랙·음량·음소거·연결 복구를 정한다. 방 복귀 여부는 영민, 소켓 안내 전달은 소희의 영역이다. 통역 실패 시 같은 발화의 대체 원음을 누가 재생하는지 [재생 큐](../playback/README.md)와 확인한다.

## 함께 확인할 장면

한 화자에 대해 영어 통역만 실패시키고 다른 언어는 유지한다. 실패한 청자의 원음과 대체 음성이 겹치지 않고 복구 후 이전 음량으로 돌아오는지 확인한다.

## 구현과 근거

[liveCall.ts](../../../frontend/src/features/call/liveCall.ts) · [liveCall.test.ts](../../../frontend/src/features/call/liveCall.test.ts) · [listener_tracks.py](../../../ai-worker/interpretation/listener_tracks.py) · [CallConnectionService.java](../../../backend/src/main/java/com/pingpong/api/call/CallConnectionService.java) · [livekit-audio.md](../../api/livekit-audio.md)
