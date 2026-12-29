---
owner: 영민
coverage: 구현 경로
---
# 청자별 재생과 취소

[연결된 책임과 안건](../../generated/dependencies.md#playback)

합성 결과를 공유하더라도 누가 무엇을 들을지는 청자마다 결정한다.

## 처리 흐름

재생기는 발화 시작 시 청자를 기록한다. 같은 화자의 앞말을 유지하면서 다른 화자는 동시에 들릴 수 있다. 청자 재접속 시 해당 청자의 이전 대기열을 비운다. 같은 화자의 직전 발화 취소와 청자 한 명의 통역 해제는 다른 동작이다.

## 어디까지 바꿀 수 있나

영민이 큐와 재생 속도, 대체 원음 삽입을 맡는다. 지호가 정한 발화 ID와 대상, 이미 들은 원음 여부를 사용한다. 긴급 표시가 있다고 현재 재생을 무조건 중단하는 규칙은 없다.

## 함께 확인할 장면

P2와 P3가 같은 영어 합성을 기다릴 때 P2만 통역을 끈다. P3의 재생을 보존한다. 다른 화자의 발화를 취소하지 않는다.

## 구현과 근거

[playback.py](../../../ai-worker/interpretation/playback.py) · [playout.py](../../../ai-worker/interpretation/playout.py) · [test_pending_playback.py](../../../ai-worker/tests/test_pending_playback.py) · [test_utterance_playback.py](../../../ai-worker/tests/test_utterance_playback.py) · [tts-playback.md](../../tts-playback.md)
