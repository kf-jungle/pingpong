---
owner: 상철
coverage: 구현 경로
---
# 게임 문맥과 언어별 번역

[연결된 책임과 안건](../../generated/dependencies.md#interpretation-translation)

한 목표 언어에 대한 원문을 번역한다. 화자·대상·방향·금지·순서를 보존한다.

## 처리 흐름

워커가 대상 언어와 시작 시점 용어를 넘긴다. 번역 단계는 해당 언어쌍의 용어를 매칭하고 긴급·취소 신호를 전달한다. 같은 언어의 원음 통과는 워커에서 처리한다.

## 어디까지 바꿀 수 있나

상철은 프롬프트와 유사도 기준을 개선할 수 있다. 번역 결과의 발화 ID·목표 언어·지시 의미를 바꾸면 지호와 영민의 호출부를 확인한다. 채팅 번역은 별도 API 경로다.

## 함께 확인할 장면

용어가 있는 문장과 없는 문장에 같은 방향·금지 지시를 넣고 보존 여부를 비교한다. 한 언어만 실패해도 성공한 언어의 합성을 진행해야 한다.

## 구현과 근거

[translation.py](../../../ai-worker/interpretation/stages/translation.py) · [glossary.py](../../../ai-worker/interpretation/stages/glossary.py) · [test_translation_call.py](../../../ai-worker/tests/test_translation_call.py) · [translation.result.json](../../../contracts/stages/translation.result.json) · [stt-translation.md](../../api/stt-translation.md)
