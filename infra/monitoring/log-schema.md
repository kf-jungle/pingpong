# 진단 파일 v1

한 줄에 JSON 객체 하나를 쓴다. events.py가 허용하는 코드, 수치, 임시 식별자만 남긴다. 음성, 대화, 번역 내용, URL, 토큰, 방과 사용자 ID, 예외 원문은 제외한다. 공통 필드는 schema_version, timestamp_utc, event, service, test_run_id이며 배포본을 확인한 경우 release_sha를 남긴다. 평시 ID는 routine이다.

| 이벤트 | 의미 |
|---|---|
| utterance | 발화 종료 감지와 STT 처리, 종료 이유, 실패 단계 |
| synthesis | 목표 언어별 번역과 합성, 첫 음성 조각, 요청·실제 음색 |
| delivery | 청자별 대기열과 첫 프레임, 원음·통역 경로 |
| http, proxy | API 429·5xx와 프록시 관측값. 같은 요청일 수 있으므로 오류 건수를 합쳐 장애 수로 해석하지 않는다 |
| media, error | LiveKit 경고 및 오류와 알려진 서비스 오류 코드 |
| host | 평시 60초, 상세 5초 주기의 호스트 표본. 네트워크 바이트는 누적값 |
| start, end, sample_loss | 시험 경계와 누락. interrupted는 중단된 시험 |
| summary | 시간별 수집 이벤트 수, 프록시 429·5xx 수, 누적 누락 수. 상세 건수와 합산하지 않는다 |

같은 utterance_id로 발화를 연결하고 목표 언어와 listener_ref로 분리한다. 워커의 시각 필드 *_at_ms는 같은 발화 기준 단조 시계의 상대값이다. 구간이 겹치므로 단순 합산하지 않는다. 첫 프레임은 LiveKit capture_frame 성공 시점이다. 스피커 출력이나 상대방 청취를 보장하지 않는다.

## 별도 시험 표본

--samples는 지정한 시험 ID와 일치하는 device, load 이벤트만 읽는다. 시험 도구가 별도로 내보낸 파일을 사용한다. 측정 기준이 검증된 played만 기기 지연에 포함한다. 아래 수치는 형식 예시다.

```jsonl
{"event":"device","timestamp_utc":"2026-12-30T00:00:00Z","test_run_id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","outcome":"played","device_e2e_ms":740}
{"event":"load","timestamp_utc":"2026-12-30T00:00:00Z","test_run_id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","phase":"measure","users":8,"rooms":2,"speakers":3,"rtt_ms":32}
```

기기 자동 수집, 모델 내부 큐와 DB 풀 대기, 배포 이력 자동 대조는 아직 연결하지 않았다. 관측되지 않은 구간은 비워 둔다.
