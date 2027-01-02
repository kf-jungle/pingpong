# 측정과 배포

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="observability"></a>

## 통역 지연과 장애 신호

[지호](../guide/responsibilities.md#지호) · 일부 연결

- **받음**　[N15 재생 시점 · 영민](../agreements/README.md#n15) / [N16 품질 표본 · 상철](../agreements/README.md#n16) / [N17 배포 환경 · 소희](../agreements/README.md#n17)
- **공동 검증** [D1 지연](../guide/speech.md#d1)

워커 송출 지연과 실제 청자 기기의 첫 재생 지연을 구분한다. GPU 실행 환경과 모델 연결도 이 경로에서 확인한다. 워커 로그는 발화 종료부터 송출 시작까지를 단계별로 기록하고, 같은 값을 1초마다 서버 A로 보내 DB에 저장한다. 청자 기기에서 통역음이 처음과 끝까지 들린 때, 화자 기기의 말끝은 워커가 두 브라우저에 물어 함께 저장한다. 실제 두 기기를 녹음해 맞춰 보는 일은 남아 있다. 음성 복제 상태 이벤트가 섞이면 AiEventController는 501을 반환한다.

**방별로 보기**　요약은 `interpretation_quality_summary`(평균·P50·P95·최저·최고·느린 원인 단계), 발화별 값은 `interpretation_quality_detail` 뷰에 있다. 방을 지워도 남는다. 시간은 모두 워커 송출까지다.

```sql
-- 최근에 통화한 방부터
SELECT * FROM interpretation_quality_summary ORDER BY last_speech_at DESC LIMIT 10;
-- 한 방에서 느렸던 말과 빨랐던 말
SELECT speed, total_ms, longest_stage, audio_ms, voice FROM interpretation_quality_detail
WHERE room_id = '<방 ID>' AND speed IS NOT NULL ORDER BY total_ms DESC;
```

**청자 기기에서 들린 때까지 보기**　`interpretation_playback_summary`가 방과 방향마다 한 줄을 준다. `p50_ms`·`p95_ms`는 화자 기기의 말끝부터 청자 기기의 첫 소리까지, `completed_p50_ms`·`completed_p95_ms`는 통역음이 끝까지 들린 때까지다. 재지 못한 말은 이유별 건수로 따로 센다. `p95_confirmed`가 `false`면 표본이 20개보다 적거나 재지 못한 말이 5%를 넘으므로 P95로 통과를 판정하지 않는다. 재생 기록이 없는 말은 송출하고 1분이 지나야 미보고로 세므로 통화가 끝나고 1분 뒤에 조회한다. 이 기능을 배포하기 전의 통화는 모두 미보고로 보인다. 개발 서버(`npm run dev`)에서는 통화 중 방 설정의 "통역에 걸린 시간"에서도 같은 값을 본다. 배포한 웹에는 이 화면이 없다. [설계 이력 (PP-25)](PP-25.md)

```sql
SELECT * FROM interpretation_playback_summary ORDER BY last_output_at DESC LIMIT 10;
-- 한 방에서 재지 못한 말과 이유
SELECT category, reason, count(*) FROM interpretation_playback_detail
WHERE room_id = '<방 ID>' GROUP BY 1, 2;
```

**책임과 인계**　지호는 측정 지점과 수신을 관리한다. 상철은 실패 분류와 평가, 영민은 재생 순번·부하, 소희는 배포 버전과 관찰을 맡는다. 이벤트 식별자와 측정 종점을 함께 확인한다.

**검증**　같은 발화에서 한 청자만 재생 보고를 누락시킨다. 미보고, 실제 미재생, 늦은 재생을 분리한다.

[latency.py](../../ai-worker/interpretation/latency.py) · [quality_reports.py](../../ai-worker/interpretation/quality_reports.py) · [playback_timing.py](../../ai-worker/interpretation/playback_timing.py) · [soundMeter.ts](../../frontend/src/features/call/soundMeter.ts) · [playback_report.py](../../ai-worker/interpretation/playback_report.py) · [AiEventController.java](../../backend/src/main/java/com/pingpong/api/call/AiEventController.java) · [InterpretationQuality.java](../../backend/src/main/java/com/pingpong/api/call/InterpretationQuality.java) · [quality.recorded.json](../../contracts/internal/quality.recorded.json) · [tts-playback.md](../tts-playback.md)

<a id="observability-quality"></a>

## 통역 정확도와 실패 분류

[상철](../guide/responsibilities.md#상철) · 일부 연결

- **받음**　[N18 부하 조건 · 영민](../agreements/README.md#n18)
- **전달**　[N16 품질 표본 · 지호](../agreements/README.md#n16)
- **공동 검증** [D1 지연](../guide/speech.md#d1)

게임 지시가 대화 상대의 올바른 행동으로 이어지는지 확인한다. 방향·수량·주체·금지·시점을 따로 평가한다. 인식이 잘못된 경우와 번역 단계가 반대로 바꾼 경우, 합성 실패를 서로 다른 원인으로 기록한다.

**책임과 인계**　상철이 평가 문장과 판정 방식을 주도한다. 지호와 공통 실패 코드를 맞추고 영민의 부하 조건과 소희의 배포 버전을 대조한다.

**검증**　미등록 문장과 등록 용어 문장을 섞어 시험하고 원래 언어와 듣는 언어, 인원, 표본 수를 남긴다. 실제 대화는 저장하지 않는다.

[qa-mvp.md](../qa-mvp.md) · [stt.py](../../ai-worker/interpretation/stages/stt.py) · [translation.py](../../ai-worker/interpretation/stages/translation.py) · [InterpretationStage.java](../../backend/src/main/java/com/pingpong/api/call/InterpretationStage.java)

<a id="observability-load"></a>

## 부하와 사용량 측정

[영민](../guide/responsibilities.md#영민) · 설계 중심

- **전달**　[N18 부하 조건 · 상철](../agreements/README.md#n18)
- **공동 검증** [D1 지연](../guide/speech.md#d1)

참여자 수, 목표 언어 수와 동시 발화가 저장소 및 재생 대기에 미치는 영향을 구분한다. 같은 언어의 청자가 늘어나면 번역 수와 재생 대상 수가 다르게 증가한다. 사용량과 비용 집계를 구분하고 실측 조건을 명시한다.

**책임과 인계**　영민이 부하 시나리오를 설계한다. 지호와 워커 측정 기준, 상철과 평가 표본을 맞춘다. 과금이나 실서비스 부하를 자동으로 발생시키지 않는다.

**검증**　동일 언어 청자 추가와 다른 언어 청자 추가를 따로 비교한다. 재접속 후 남은 요청을 중복 집계하지 않는다.

[UsageController.java](../../backend/src/main/java/com/pingpong/api/usage/UsageController.java) · [playback.py](../../ai-worker/interpretation/playback.py) · [qa-mvp.md](../qa-mvp.md)

<a id="observability-deployment"></a>

## 배포와 모니터링

[소희](../guide/responsibilities.md#소희) · 구현 경로

- **전달**　[N17 배포 환경 · 지호](../agreements/README.md#n17)
- **공동 검증** [D1 지연](../guide/speech.md#d1)

웹과 각 서비스가 어떤 코드와 설정으로 동작하는지 확인한다. 문서의 배치안은 현재 가동 내역을 의미하지 않는다. 웹·API·미디어·워커의 배포 대상을 구분한다. 이전 버전으로 돌아갈 때 API·스키마·워커 계약도 호환되는지 확인한다.

**책임과 인계**　소희는 배포 절차와 버전 추적, 지호는 GPU 실행 환경을 맡는다. 모델 제공자를 바꾸면 상철과 영민이 인식·번역·합성 호출을 점검한다.

**검증**　코드만 보고 실제 모델이 실행됐다고 판단하지 않는다. 배포 커밋과 모의·실제 제공자 구분을 확인하고 민감한 설정값은 기록하지 않는다.

[배포](../../infra/README.md) · [미디어](../../infra/media/README.md) · [워커](../../infra/worker/README.md) · [config.py](../../ai-worker/interpretation/config.py)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
