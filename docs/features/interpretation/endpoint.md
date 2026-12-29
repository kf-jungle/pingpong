---
owner: 지호
coverage: 일부 연결
---
# 말끝 판단과 발화 ID

[연결된 책임과 안건](../../generated/dependencies.md#interpretation-endpoint)

짧은 호흡으로 끊긴 부정문을 명령문으로 먼저 보내지 않도록 발화 경계를 판단한다.

## 처리 흐름

현재 워커는 최소 무음 0.5초와 20초 강제 분할을 사용하고 최종 인식만 요청한다. 미완성 문장 판별 함수가 있지만 현재 워커는 호출하지 않는다. 설계안의 중간 결과 결합·증분 통역은 별도 설계안이다.

## 어디까지 바꿀 수 있나

무음 임계값은 지호가 비교 실험한다. 상철과 맞출 것은 같은 발화 ID에 대해 중간·최종을 구분하고 늦은 결과를 버리는 규칙이다. 중간값으로 번역을 시작하는 변경은 재생까지 영향을 준다.

## 함께 확인할 장면

‘확킬하지 … 마’의 쉼을 바꿔 가며 반대 지시가 먼저 나가는지 관찰한다. 지연은 발화 종료와 실제 첫 재생 시각을 나누어 기록한다.

## 구현과 근거

[worker.py](../../../ai-worker/interpretation/worker.py) · [end_of_speech.py](../../../ai-worker/interpretation/end_of_speech.py) · [stt.partial.json](../../../contracts/stages/stt.partial.json) · [stt.result.json](../../../contracts/stages/stt.result.json) · [stt-translation.md](../../api/stt-translation.md)
