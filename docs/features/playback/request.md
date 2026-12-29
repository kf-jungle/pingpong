---
owner: 영민
coverage: 구현 경로
---
# 합성 요청과 실패 처리

[연결된 책임과 안건](../../generated/dependencies.md#playback-request)

상철의 번역 결과와 소희의 음색 정보를 연결하고, 지호가 정한 시간 안에서 합성 결과를 큐로 넘긴다.

## 처리 흐름

RoomPlayback.submit은 해당 언어의 청자를 확인하고 음색을 선택한다. create_voice_playback은 복제 호출과 기본음 함수를 연결한다. 대체 원음과 재생 순서는 재생기에서 관리한다.

## 어디까지 바꿀 수 있나

재시도와 대기 시간 배분은 영민이 주도할 수 있다. 기본음 대체를 모델과 호출부 양쪽에서 중복 수행하지 않는다. 첫 조각 이후 동작과 전체 마감을 바꾸려면 입출력 규칙을 다시 확인한다.

## 함께 확인할 장면

같은 언어의 두 청자에게 한 발화가 전달될 때 중복 요청을 확인한다. 복제 실패가 기본음 실패로 이어져도 같은 차례의 대체 원음은 한 번만 전달한다.

## 구현과 근거

[voice_playback.py](../../../ai-worker/interpretation/voice_playback.py) · [tts.py](../../../ai-worker/interpretation/stages/tts.py) · [playback.py](../../../ai-worker/interpretation/playback.py) · [test_voice_playback.py](../../../ai-worker/tests/test_voice_playback.py) · [tts.request.json](../../../contracts/stages/tts.request.json) · [tts-room-functions.md](../../api/tts-room-functions.md)
