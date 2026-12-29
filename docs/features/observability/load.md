---
owner: 영민
coverage: 설계 중심
---
# 부하와 사용량 측정

[연결된 책임과 안건](../../generated/dependencies.md#observability-load)

참여자 수, 목표 언어 수와 동시 발화가 저장소 및 재생 대기에 미치는 영향을 구분한다.

## 처리 흐름

같은 언어의 청자가 늘어나면 번역 수와 재생 대상 수가 다르게 증가한다. 사용량과 비용 집계를 구분하고 실측 조건을 명시한다.

## 어디까지 바꿀 수 있나

영민이 부하 시나리오를 설계한다. 지호와 워커 측정 기준, 상철과 평가 표본을 맞춘다. 과금이나 실서비스 부하를 자동으로 발생시키지 않는다.

## 함께 확인할 장면

동일 언어 청자 추가와 다른 언어 청자 추가를 따로 비교한다. 재접속 후 남은 요청을 중복 집계하지 않는다.

## 구현과 근거

[UsageController.java](../../../backend/src/main/java/com/pingpong/api/usage/UsageController.java) · [playback.py](../../../ai-worker/interpretation/playback.py) · [qa-mvp.md](../../qa-mvp.md)
