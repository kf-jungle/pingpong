---
owner: 지호
coverage: 일부 연결
---
# 통역 지연과 장애 신호

[연결된 책임과 안건](../../generated/dependencies.md#observability)

워커 송출 지연과 실제 청자 기기의 첫 재생 지연을 구분한다. GPU 실행 환경과 모델 연결도 이 경로에서 확인한다.

## 처리 흐름

워커 로그는 발화 종료부터 송출 시작까지를 단계별로 기록한다. 서버 A의 이벤트 수신과 청자 보고 모듈이 있어도 실기기 측정이 연결됐다는 증거는 아니다. 음성 복제 상태 이벤트가 섞이면 AiEventController는 501을 반환한다.

## 어디까지 바꿀 수 있나

지호는 측정 지점과 수신을 관리한다. 상철은 실패 분류와 평가, 영민은 재생 순번·부하, 소희는 배포 버전과 관찰을 맡는다. 이벤트 식별자와 측정 종점을 함께 확인한다.

## 함께 확인할 장면

같은 발화에서 한 청자만 재생 보고를 누락시킨다. 미보고, 실제 미재생, 늦은 재생을 분리한다.

## 구현과 근거

[latency.py](../../../ai-worker/interpretation/latency.py) · [playback_report.py](../../../ai-worker/interpretation/playback_report.py) · [AiEventController.java](../../../backend/src/main/java/com/pingpong/api/call/AiEventController.java) · [InterpretationQuality.java](../../../backend/src/main/java/com/pingpong/api/call/InterpretationQuality.java) · [quality.recorded.json](../../../contracts/internal/quality.recorded.json) · [tts-playback.md](../../tts-playback.md)
