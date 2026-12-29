# 07 · 장애 복구와 재시도

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

<a id="failures"></a>

## 실패한 단계부터 찾기

| 상황 | 실행할 동작 | 담당 |
|---|---|---|
| STT 오류·시간 초과 | 해당 발화의 번역을 생략한다. 실제 무음과 오류를 구분한다. 이전 지시를 취소하지 않는다. | 상철이 실패를 반환하고 지호가 슬롯을 닫음 |
| 일본어만 번역 실패 | 일본어 합성만 생략한다. 영어 성공분은 즉시 합성한다. | 상철·지호 |
| 등록 음색이 준비되지 않음 | 통역 권한이 유효하면 처음부터 기본음을 사용한다. 복제 실패 횟수로 세지 않는다. | 소희 결정, 영민 호출 |
| 복제 도중 실패 | 첫 PCM 콜백 전달 전이고 [대체 조건](#fallback)에 맞을 때만 기본음 1회. 이후 실패는 나머지 조각을 폐기한다. | 소희 결정, 영민 실행 |
| 원음 대체 | 재생 전에는 허용·미청취·기한 내·미취소 조건에서 한 번. 재생 도중 장애는 [기존 원음 대체 규칙](../../tts-playback.md)을 따른다. `submit`이 처리했으면 워커가 다시 넣지 않는다. | 지호가 권한 제공, 영민이 1회 재생 |
| Redis 단절·워커 교체 | 마지막 유효 설정으로 원음 통화를 유지한다. 복제는 중단하며 재접속 후 최신 설정으로 새 발화부터 처리한다. | 지호 |
| GPU 장애·미배정 | 외부 전송 허용 범위에 한해 대체 경로를 검토한다. 기본은 외부 전송 비활성이다. | 지호가 연결, 각 모델 담당이 입력 검증 |
| 서버 A 장애 | 상태·품질 이벤트만 보관 후 같은 `event_id`로 재전송한다. 토큰·서명 URL·음성·원문은 재전송 대기열에 넣지 않는다. | 지호가 송신, 영민이 A 수신 경계 확인 |

<a id="fallback"></a>

## 복제 실패 시 한 번만 다시 요청하기

**현재 코드**　`stages/voice.py`에 기본음 배정과 `select_speaker_voices`가 있다. `RoomPlayback.submit`과 `_select_voice`도 음색 후보·준비 상태를 확인한다. `VoiceClones.synthesize` 안에는 복제 실패 후 기본음 콜백으로 넘어가는 경로가 있다. 그 바깥에 다시 재시도 루프를 두면 같은 문장이 반복될 수 있다.

**대체는 한 군데에서만 실행한다.** 운영 연결에서는 `select_speaker_voices`가 ID 배정을 담당하고 `decide_voice`가 그 결과에 허용 조건을 붙인다. 복제 실패 시 기존 `VoiceClones.synthesize → default` 경로에서 `decide_fallback`을 한 번 호출한다. 계획이 `clone`이고 `allow_default_retry=true`이며, 아직 활성 상태이고 차단·취소가 없으며 유효 청자가 남고, `emitted_bytes == 0`, `retries == 0`, `remaining_ms > 0`일 때만 ID가 나온다. 영민이 해당 작업에 재시도 횟수를 먼저 기록하고 `player.use_default_voice`를 거쳐 기본음을 한 번 요청한다. 합성 조각을 이미 콜백으로 보냈으면 남은 조각만 버린다. 발화 전체를 다시 읽지 않는다.

**권한 확인**　복제 권한 확인에서 403을 받으면 해당 화자의 복제음·기본음 합성과 원음 재송출을 차단한다. 실시간 원음 통화는 유지한다. 409는 복제만 불가능하므로 참가와 통역 권한이 유효하면 기본음으로 전환할 수 있다. 이때도 첫 전달·잔여 시간·시도 횟수 조건을 지킨다. [복제 확인 명세](../../api/voice-sample.md)와 [실패 처리 흐름](../../guide/voice.md#c2)을 따른다.

<a id="limits"></a>

## 시간 제한과 지연 측정

**현재 설정과 목표를 구분한다.** `STT_TIMEOUT_MS=1000`, `TRANSLATION_TIMEOUT_MS=1500`, `INTERPRETATION_LIMIT_SECONDS=3`, `ORIGINAL_DELAY_LIMIT_SECONDS=10`은 코드 기본값이다. 각 단계와 재호출은 발화의 남은 예산을 넘기지 않는다. 최초 통역음 P50 700ms 이하·P95 1,000ms 이하는 그림의 목표다. 아직 달성 여부를 측정하지 않았다.

서버의 첫 송출과 기기의 첫 재생을 구분한다. [실제 측정 기준](../../guide/speech.md#d1)과 [앱 보고 제안](09-open-questions.md#report)을 확인한다.

<a id="budget"></a>

## 단계별로 얼마까지 기다릴까

**시간 계산 개발안**　지호가 발화마다 단조 시계로 `deadline = ended_at + interpretation_limit_seconds`를 만든다. `ended_at`은 마지막으로 말한 시점이다. 무음을 기다린 시간, 대기열, 권한 확인도 이 안에 들어간다. 각 단계 진입 직전과 비동기 응답 직후에 `R = max(0, floor((deadline - now) × 1000))`을 다시 계산한다. 1ms 미만은 0으로 본다. 테스트는 정수 ms 시계를 사용한다.

| 구간 | 상한과 기한 처리 |
|---|---|
| 인식 | `min(R, STT_TIMEOUT_MS)`. 시간 초과 시 인식 결과와 늦은 취소를 적용하지 않는다. |
| 번역 | 언어마다 `min(R, TRANSLATION_TIMEOUT_MS)`. 잘못된 언어로 인한 한 번의 재요청도 최초 번역 마감을 공유한다. 다른 언어의 예산은 독립적이다. |
| 준비·권한 확인 | 준비 조회는 `min(150, R // 4)` ms. 확인과 참조 요청은 각각 최대 150ms이며 남은 시간보다 길게 기다리지 않는다. 확인할 시간이 없으면 복제하지 않는다. 통역 권한까지 미확인이면 송출하지 않는다. |
| 합성 시작 | 준비 확인 후의 `R` 전체가 최초 재생 가능 시점까지의 상한이다. 복제와 기본음은 같은 마감을 쓴다. 콜백에 이미 PCM을 보냈다면 재시도하지 않는다. |
| 스트림 열기 | 기존 [복제 어댑터](../../../ai-worker/interpretation/stages/voice_clone.py) 기준으로 시작 예산 `B`가 150ms 이상이면 `reserve = min(500, B // 3)`, 아니면 0이다. 복제 연결은 `B − reserve`까지 기다린다. 스트림이 열리면 이 연결 제한만 풀고 원래 마감은 유지한다. |
| 재생 가능 이후 | 최초 48,000바이트 누적 또는 짧은 합성 정상 종료가 기준이다. 최초 마감으로 이미 시작한 음성을 자르지 않는다. 진행 중인 스트림은 [재생기](../../../ai-worker/interpretation/playback.py)의 누적 음성 소진 예상 시각 + 2초까지 새 조각이 없으면 닫는다. |
| 원음 대체 | 첫 송출 전 허용된 경우만 `now < ended_at + original_delay_limit_seconds`에서 1회. 이 마감을 통역 재시도에 쓰지 않는다. |

**계산 예시**　말끝이 0ms이고 한도가 3,000ms라면 500ms에 시작한 인식은 최대 1,000ms, 950ms에 시작한 번역은 최대 1,500ms다. 준비를 마치고 2,100ms에 복제 요청을 시작하면 900ms 중 연결에 최대 600ms를 쓴다. 2,700ms에 실패하면 권한 재확인과 기본음에 합쳐서 최대 300ms가 남는다. 3,000ms에 처음 도착한 결과는 버린다.

**만료 처리**　시작 전 `R=0`이면 모델 요청을 만들지 않는다. 대기 중에는 외부 작업을 취소하고 정리한다. 종료된 시도의 늦은 결과는 버린다. 최초 마감 전에 재생 가능한 버퍼를 확보한 경우와 원음 대체는 위의 별도 규칙을 따른다.

<a id="logs"></a>

## 같은 발화의 실패를 어떻게 추적할까

**서버 C 내부 로그 개발안**　[현재 지연 로그](../../../ai-worker/interpretation/latency.py)와 [서버 A의 이벤트 규격](04-data-contracts.md#network)을 구분한다. 아래 필드는 로컬 구조화 로그 전용이다. A에 그대로 보내거나 새 오류 코드를 공용 응답에 넣지 않는다.

| 항상 기록할 키 | 타입과 값 |
|---|---|
| `at / event / stage` | UTC ISO 8601 문자열, `started / ready / first_sent / finished`, `endpoint / stt / directive / translation / voice / tts / playback` |
| `utterance_id / sequence / segment_seq` | 무작위 발화 ID 문자열, 1 이상 방 순번, 0 이상 구간 순번. 말끝 판정 이후부터 기록 |
| `target_lang / attempt` | 언어 분배 전 `null`, 이후 목표 언어 문자열. 최초 0, 해당 단계 재시도 1 |
| `elapsed_ms / remaining_ms` | 말끝부터 경과한 정수 ms와 남은 최초 예산. 음수는 0으로 제한 |
| `outcome / error_code / reason` | 종료 전 세 값은 `null`. 종료 시 `ok / skipped / cancelled / expired / failed`, 단계 오류 또는 `null`, 아래 사유 또는 `null` |

- 지호는 말끝 판정 완료와 언어별 작업 종료를, 상철은 인식·번역을, 소희는 음색 판단을, 영민은 판정·합성·송출을 기록한다. 각 단계의 `started / finished`는 시도당 한 쌍이다. 말끝은 완료 한 건만 기록한다. 실제 시작 전 기한이 지난 경우에는 시작 기록 없이 `finished`만 남긴다.
- `ready`는 합성 버퍼가 처음 재생 가능해질 때, `first_sent`는 서버가 첫 프레임을 전달할 때 각각 언어별 최대 한 번 기록한다. 후속 조각은 로그를 남기지 않는다. 첫 송출 이후 장애가 나도 두 번째 첫 송출로 세지 않는다. 앱 재생은 [별도 측정](09-open-questions.md#report)이다.
- **코드**　단계별로 `STT_TIMEOUT / STT_FAILED`, `TRANSLATION_TIMEOUT / TRANSLATION_FAILED`, `TTS_TIMEOUT / TTS_FAILED`만 해당 단계 결과에 사용한다. 성공과 일반 취소는 `error_code=null`이다. 전체 마감으로 요청을 시작하지 못한 경우 `expired`와 `deadline`을 기록한다.
- **내부 사유**　`silent / no_listener / invalid_input / access_denied / revoked / cancelled / stale / deadline / stream_gap / provider_error / internal_error` 중 하나를 쓴다. 정상 완료는 `null`이다. 이미 종료한 시도에 온 중복 결과는 합계만 세고 종료 로그를 다시 쓰지 않는다.
- **금지 정보**　원음·원문·번역·인증 정보·서명 URL·참여자 ID·방 코드·음색 ID·예외 원문은 남기지 않는다. 로컬 파일 보관이나 외부 전송을 새로 켜지 않는다. 예시는 [공통 예시](examples.json)의 `log_samples`에 있다.

---

← [06 동시 처리와 재생 순서](06-runtime.md)　·　[목차](README.md)　·　[08 개발 순서와 테스트](08-testing.md) →
