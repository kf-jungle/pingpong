---
owner: 상철
coverage: 일부 연결
---
# 용어집 버전과 오역 교정

[연결된 책임과 안건](../../generated/dependencies.md#glossary)

게임·장르·방의 용어를 합치고 새 발화에서 교정 결과를 사용한다. 역번역 요청과 추천은 등록 API의 완료 여부와 별도로 확인한다.

## 처리 흐름

교정 미리보기 후 방에 저장한다. API 서버가 용어집 버전을 반영하고 갱신을 알린다. 워커는 한 발화에 고정된 용어를 인식 힌트와 번역 매칭에 각각 쓴다.

## 어디까지 바꿀 수 있나

상철이 용어 선택과 충돌 처리를 정한다. 소희는 알림 전달, 영민은 키·저장 규칙, 지호는 발화별 스냅샷 유지를 맡는다. 화면의 저장 성공을 워커 적용 완료로 간주하지 않는다.

## 함께 확인할 장면

발화 도중 용어를 바꾸고 첫 발화와 다음 발화가 각각 단일 버전을 사용하는지 확인한다. 알림 누락 또는 Redis 반영 실패 시나리오도 분리한다.

## 구현과 근거

[RoomTermService.java](../../../backend/src/main/java/com/pingpong/api/glossary/RoomTermService.java) · [room_state.py](../../../ai-worker/interpretation/room_state.py) · [glossary.py](../../../ai-worker/interpretation/stages/glossary.py) · [glossary.json](../../../contracts/redis/glossary.json) · [RoomTermRegistrationTests.java](../../../backend/src/test/java/com/pingpong/api/glossary/RoomTermRegistrationTests.java) · [terms.md](../../guide/terms.md)
