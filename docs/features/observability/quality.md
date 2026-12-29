---
owner: 상철
coverage: 일부 연결
---
# 통역 정확도와 실패 분류

[연결된 책임과 안건](../../generated/dependencies.md#observability-quality)

게임 지시가 대화 상대의 올바른 행동으로 이어지는지 확인한다.

## 처리 흐름

방향·수량·주체·금지·시점을 따로 평가한다. 인식이 잘못된 경우와 번역 단계가 반대로 바꾼 경우, 합성 실패를 서로 다른 원인으로 기록한다.

## 어디까지 바꿀 수 있나

상철이 평가 문장과 판정 방식을 주도한다. 지호와 공통 실패 코드를 맞추고 영민의 부하 조건과 소희의 배포 버전을 대조한다.

## 함께 확인할 장면

미등록 문장과 등록 용어 문장을 섞어 시험하고 원래 언어와 듣는 언어, 인원, 표본 수를 남긴다. 실제 대화는 저장하지 않는다.

## 구현과 근거

[qa-mvp.md](../../qa-mvp.md) · [stt.py](../../../ai-worker/interpretation/stages/stt.py) · [translation.py](../../../ai-worker/interpretation/stages/translation.py) · [InterpretationStage.java](../../../backend/src/main/java/com/pingpong/api/call/InterpretationStage.java)
