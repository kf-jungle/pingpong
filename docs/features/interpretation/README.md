---
owner: 지호
coverage: 구현 경로
---
# 워커의 발화와 언어 분배

[연결된 책임과 안건](../../generated/dependencies.md#interpretation)

통역 흐름과 장애 복구를 조율한다. 화자의 말 한 건은 같은 목표 언어를 쓰는 청자끼리 번역 결과를 공유한다.

## 처리 흐름

사람의 마이크만 구독한다. 발화 시작 때 참여자·언어·용어집을 고정하고 종료 시 순번을 부여한다. 대상 언어를 집합으로 만들고 해당하지 않는 언어는 건너뛴다. 화자가 나가면 처리 중 작업과 재생을 취소한다.

## 어디까지 바꿀 수 있나

지호가 말끝·대상·마감·원음 대체 조건을 관리한다. [인식](recognition.md)과 [번역](translation.md)은 상철의 결과를 사용하고 [재생](../playback/README.md)은 영민의 큐를 호출한다. 모델별 오류 해석은 각 단계에서 한다.

## 함께 확인할 장면

P1이 한국어로 말하고 P2·P3는 영어, P4는 일본어로 듣는다. 번역은 영어·일본어 각각 한 번이다. P2의 통역 해제가 P3의 재생을 중단하지 않아야 한다.

## 구현과 근거

[worker.py](../../../ai-worker/interpretation/worker.py) · [dispatch.py](../../../ai-worker/interpretation/dispatch.py) · [room_state.py](../../../ai-worker/interpretation/room_state.py) · [listener_tracks.py](../../../ai-worker/interpretation/listener_tracks.py) · [test_worker_recovery.py](../../../ai-worker/tests/test_worker_recovery.py) · [speech.md](../../guide/speech.md)
