---
owner: 상철
coverage: 일부 연결
---
# 음성 인식과 지시 판별

[연결된 책임과 안건](../../generated/dependencies.md#interpretation-recognition)

발화 음성과 화자 언어를 받아 원문과 인식 결과를 돌려준다. 표시는 있어도 긴급·취소 판단이 아직 연결되지 않았다.

## 처리 흐름

STT 제공자 설정에 따라 모의 결과 또는 모델 응답을 사용한다. 설정이 켜져 있으면 용어를 힌트로 보낸다. 현재 실제·모의 결과 모두 is_urgent와 is_cancel을 false로 만든다.

## 어디까지 바꿀 수 있나

모델·인식 힌트·실패 분류는 상철이 주도한다. 실제 취소 대상은 워커가 찾아 재생기에 알린다. ‘마’라는 말 하나로 앞 발화를 취소하지 않는다.

## 함께 확인할 장면

일반·긴급·직전 지시 취소·‘취소하지 말고’ 네 사례를 비교한다. 플래그를 직접 넣어 본 테스트와 실제 음성에서 판별한 결과를 구분한다.

## 구현과 근거

[stt.py](../../../ai-worker/interpretation/stages/stt.py) · [config.py](../../../ai-worker/interpretation/config.py) · [test_stt_call.py](../../../ai-worker/tests/test_stt_call.py) · [stt.result.json](../../../contracts/stages/stt.result.json) · [stt-translation.md](../../api/stt-translation.md)
