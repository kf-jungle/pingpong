---
owner: 소희
coverage: 구현 경로
---
# TTS 모델과 음성 조각

[연결된 책임과 안건](../../generated/dependencies.md#voice-model)

번역문과 허용된 음색을 받아 재생 가능한 음성 조각을 돌려준다. 모델 개선은 여기서 시작한다.

## 처리 흐름

서버 C가 등록 화자 정보 또는 허용된 참조를 확인한 뒤 모델을 호출한다. 모델 출력은 24 kHz 모노 PCM16이다. [권한 확인](access.md)을 먼저 통과해야 한다. 첫 음성 조각 전 복제에 실패하면 남은 시간 안에서 기본음을 시도할 수 있다. 조각 전달이 시작된 뒤에는 같은 문장을 다시 합성하지 않는다.

## 어디까지 바꿀 수 있나

모델·버퍼·추론 최적화는 소희가 주도한다. 영민과는 입력 식별자, PCM 형식, 첫 조각 이후 오류의 의미를 맞춘다. 지호의 발화 마감과 기존 권한 확인을 우회하지 않는다.

## 함께 확인할 장면

첫 조각 전 실패, 도중 실패, 사용자 철회를 분리한다. 기본음 요청에는 샘플 정보가 없어야 한다. 성능 비교 시 모델의 첫 조각과 청자 기기 첫 소리를 구분한다.

## 구현과 근거

[qwen_speech.py](../../../ai-worker/interpretation/stages/qwen_speech.py) · [qwen_voice.py](../../../ai-worker/interpretation/stages/qwen_voice.py) · [voice_clone.py](../../../ai-worker/interpretation/stages/voice_clone.py) · [default.request.json](../../../contracts/voice/default.request.json) · [test_qwen_voice.py](../../../ai-worker/tests/test_qwen_voice.py) · [voice-sample.md](../../api/voice-sample.md)
