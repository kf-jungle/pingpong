# 08 · 개발 순서와 테스트

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

<a id="testing"></a>

## 담당자별 시작점과 완료 기준

**1차 작업은 병렬로 진행한다.** 각자 [공통 예시](examples.json)의 `flow`를 입력으로 쓴다. 테스트용 `u17`에서 상철의 STT 결과에 두 표시가 `false`인 상태에서 영민의 긴급 판별 결과 `true`로 바뀌는 경계를 확인할 수 있다.

| 담당 | 처음 만들거나 바꿀 것 | 연결 전 완료 기준 |
|---|---|---|
| 지호 | 화자별 직전 후보·연결 세대, `_interpret → _speak` 판정 전달, 언어별 작업 종료 | P1·P5 동시 발화가 섞이지 않고 영어 1회·일본어 1회. 늦은 STT와 누락 슬롯 재현 |
| 상철 | `transcribe / translate` 입출력 고정, 용어 추출과 금지 표현 검사 | 긴급·취소 네 조합을 번역 결과에도 유지. 잘못된 언어의 재시도는 해당 언어만 1회 |
| 소희 | 기존 음색 선택 경로 통합, 등록·기본·중단과 대체 결정, GPU 3 입력 검증 | 준비 목록 없음·불일치·거절·삭제·철회·첫 조각 전후를 구분. 원음 운율은 합성 요청에서 제외 |
| 영민 | `decide_directive`, 대상 ID 지정, 우선 대기열과 합성 단일 콜백, 청자별 취소 | 정정 대상 외의 큐를 보존. 첫 조각 이후 재시도 0회. P2 통역 해제 뒤 P3·P4 정상 재생 |

**2차 통합**　지호와 영민이 ⑥→⑦에서 잘못된 이전 발화를 지우지 않는지 확인한다. 상철과 영민은 ⑦→⑧→⑨의 두 표시를 왕복 검증한다. 소희와 영민은 ⑨→⑩에서 모델 호출 횟수와 대체 시점, 상철의 PP-150 연동을 함께 확인한다. 마지막으로 네 명이 2인 통화와 5인 동시 발화에서 실제 앱 재생까지 점검한다.

<a id="start"></a>

## 팀원 구현을 기다리지 않고 시작하기

**먼저** `examples.json`을 테스트에서 읽어 각자의 입력만 복사한다. **다음** 아래 대역으로 호출 횟수와 인자를 검증한다. **마지막** 한 번에 한 경계만 실제 함수로 교체하고 동일한 테스트를 반복한다. 개발용 대역을 배포 경로에서 불러오지 않는다.

| 담당 | 첫 함수 → 다음 함수 | 아직 없는 의존성 대신 쓸 값 | 기존 회귀 테스트 |
|---|---|---|---|
| 지호 | `group_listeners` → `_interpret` → `_speak` | `flow.listeners`와 `flow.stt_result`. 판별기는 `flow.directive`, 번역기는 요청의 언어·ID·표시를 복사한 결과를 돌려준다. `submit / skip`은 호출만 기록한다. | `test_worker_recovery.py` |
| 상철 | `transcribe` → 용어 선택 → `translate` | `flow.stt_request`와 합성한 무음 바이트로 포맷을 확인한다. 모델 대역은 `provider_samples`와 `flow.translation_result`를 사용한다. 실제 인식률은 대역으로 평가하지 않는다. | `test_stages.py`, `test_glossary.py`, `test_stt_call.py`, `test_translation_call.py` |
| 소희 | `decide_voice` → `decide_fallback` → 합성 입력 구성 | `flow.voice_state`를 복사하고 권한 조회는 204·403·409를 주입한다. 모델 대역은 960바이트 PCM을 한 번 보내거나 첫 조각 전후에 실패시킨다. | `test_voice.py`, `test_voice_clone.py` |
| 영민 | `decide_directive` → `priority_key` → `submit / cancel` | `directives`의 이전 지시와 `flow.voice_plan`을 쓴다. 합성 대역에서 `play`를 호출하고 `flow.tts_result`를 돌려준다. 청자별 송출 함수에는 기록기만 연결한다. | `test_playback.py`, `test_playback_regression.py` |

실행 위치는 `ai-worker/`다. 예를 들어 `uv run pytest -q tests/test_stages.py tests/test_voice.py`로 기존 동작을 확인한다. 위 파일들은 기존 회귀 검사다. ★ 함수의 예시는 구현 PR에서 별도 테스트로 연결한다.

<details>
<summary>바로 실행하기 · GPU 없이 여섯 단계 객체의 필드와 번역 → 합성 인계를 확인한다</summary>

저장소의 `ai-worker/`에서 실행한다. JSON의 배열은 단계 객체에 전달하기 전에 튜플로 바꾼다.

```bash
uv run python - <<'PY'
import json
from pathlib import Path
from interpretation.stages.glossary import Term
from interpretation.stages.stt import SttRequest, SttResult, Word
from interpretation.stages.translation import TranslationRequest, TranslationResult
from interpretation.stages.tts import TtsRequest, TtsResult, build_tts_request

f = json.loads(Path("../docs/architecture/interpretation/examples.json").read_text(encoding="utf-8"))["flow"]
for name, kind in (("stt_request", SttRequest), ("translation_request", TranslationRequest)):
    data = dict(f[name])
    data["terms"] = tuple(Term(**row) for row in data["terms"])
    kind(**data)
stt = dict(f["stt_result"])
stt["words"] = tuple(Word(**row) for row in stt["words"])
assert SttResult(**stt).is_final
tr = TranslationResult(**f["translation_result"])
plan = f["voice_plan"]
req = TtsRequest(**f["tts_request"])
assert build_tts_request(tr, sequence=req.sequence, voice_sample_id=plan["voice_sample_id"],
                         default_voice_id=plan["default_voice_id"]) == req
assert TtsResult(**f["tts_result"]).utterance_id == tr.utterance_id
print("단계 객체와 합성 요청 일치")
PY
```

</details>

<a id="cases"></a>

## 공통 예시의 입력과 기대 결과

[examples.json](examples.json)에서 아래 키를 찾아 입력과 출력을 대조한다. 각 예시는 독립적이다. `override`는 기준 객체에서 해당 키만 덮어쓴다. `null`과 빈 목록은 그대로 적용한다.

| 담당 | 입력 | 통과 기준 |
|---|---|---|
| 지호 | `flow.listeners`와 `flow.stt_request` | `expected_groups`와 같은 청자 구성. 영어·일본어 각 1건. 실패한 언어만 `skip` 처리 |
| 상철 | `flow.stt_result`와 `directive`, `provider_samples` | 번역 요청·응답의 발화 ID, 목표 언어, 금지 의미와 두 표시 유지 |
| 영민 | `directives` 20건의 `current / previous` | `expected`의 행동·표시·대상 ID 일치. `is_final` 생략 시 true, `error_code` 생략 시 null로 읽음 |
| 소희 | `flow.voice_state`에 `voice_cases` 9건 적용 | `expected`대로 등록음·기본음·중단 결정. 중단 시 음색 ID를 둘 다 비움 |
| 소희 → 영민 | `flow.voice_plan`과 `fallback.base`에 `fallback.cases` 8건 적용 | 기본음 ID가 나오면 해당 언어만 1회 재호출. null이면 호출하지 않음 |
| 지호·영민 | `queue_cases`, `worker_api` | 순서·취소·재접속·지연 응답과 내부 HTTP 성공 응답을 대조. 혼합 재생 중 취소 예시는 B2 비교안 |
| 상철·영민 | `sound_cases` | 의성어 분기 설정별 경로를 비교하고 원음 재생 권한은 별도 확인 |

`repository_examples`는 [저장소 예시](../../../contracts/README.md)의 기준 커밋 사본이다. 테스트 입력으로 사용할 수 있으나 실제 인식 정확도, 재접속, 동시 처리, 음질과 지연은 기기·모델을 연결해 검증해야 한다.

<a id="boundaries"></a>

## 정상·실패·경계 조건을 재현하는 순서

`examples.json`의 `stage_cases`는 `flow`에서 같은 이름의 객체를 복사한 뒤 `override`의 키를 덮어쓰고 `omit`의 키를 제거한다. `expected`는 비교할 항목만 담는다. 모의 시계의 0은 말끝이다. 경합은 실제 시간 대기 대신 두 작업을 각각 `asyncio.Event`에서 멈추고 `events` 배열 순서로 해제한다.

| 담당 | 정상 | 실패 | 경계 |
|---|---|---|---|
| 지호 | 같은 영어 청자 2명과 일본어 1명 → 작업 2개 | 인식 오류 → 번역 0회, 두 언어 모두 닫힘 | `budget_cases`의 2,999ms와 3,000ms 비교. 늦은 결과가 슬롯을 다시 열지 않음 |
| 상철 | `확킬`만 번역에 사용하고 금지 표현 유지 | ID·목표 언어·긴급 표시 불일치 → 그 언어 합성 0회 | 잘못된 언어 재요청 1회, 두 번째 실패 시 중지. 긴급·취소 네 조합 각각 검사 |
| 소희 | 승인된 샘플 → `clone` | 403 → `stop`, 기본음과 원음 재송출 0회 | 승인 목록 없음과 빈 목록 구분. 콜백 전달 0바이트와 960바이트에서 대체 1회와 0회 |
| 영민 | `u17` 긴급 우선 후 `u16` 보존 | 대상이 다른 화자·다른 연결이면 취소 0회 | 복제·기본음 결과 역전, 중복 조각, 이미 재생 중인 청자와 대기 청자 분리 |

`race_cases`는 예약·인계·조각 수락 횟수를, `cache_cases`는 같은 키의 공유와 무효화를 검증한다. `log_samples`의 키만 허용하고 민감한 값이 하나라도 기록되면 실패로 본다. `queue_cases`의 B2 비교안은 [현행 동작](05-decisions.md#directives) 검사와 분리한다.

<details>
<summary>추가 예시를 자동 검사로 옮길 때의 입력 규칙</summary>

- `rule_inputs`는 한국어 테스트용이다. `corrections`의 각 쌍은 이전 문장과 새 문장 순이다. 이미 `previous.is_instruction`이 있으면 해당 값을 우선한다. `stage_cases`에서 `translation_result`는 영어 요청과 대조한다. `submit / skip`은 호출 횟수다. `invalid_input`은 내부 검증에서 거절한 경우다.
- `budget_cases`는 각 행을 독립 실행한다. 시각은 말끝부터 `elapsed_ms`, 한도는 전체 3,000ms·STT 1,000ms·번역 1,500ms다. `stt_ms / translation_ms / reserve_ms`는 각각 그 시각에 해당 단계를 시작할 때의 상한과 복제 연결 예비분이다. 세 값을 더하지 않는다.
- `race_cases`는 청자 한 명에 원음 대체를 끈 상태다. `reserve`는 언어 슬롯 생성, `translation_done`은 유효한 번역 반환, `pcm`은 현 시도의 다음 960바이트다. `play`는 재생기 콜백에 인계한 유효 조각 수다. `old_pcm / duplicate_pcm / gap`은 각각 이전 시도, 중복, 예상 번호보다 큰 조각이다. `clone_failed`에는 대체가 허용되고 시간과 권한이 남아 있다. `revoked`는 통역 권한 철회다.
- `cache_cases`는 같은 영어 발화에 대한 누적 모델 호출 수 `requests`, 남은 청자 수 `listeners`, 활성 생산 작업 수 `active`를 본다. `finish`는 마지막 소비까지 끝낸 상태다. `same_slot_changed_input`은 동일 슬롯에 다른 번역문을 넣은 경우다.
- `log_samples`는 일부 시점만 뽑은 예시다. 영어가 먼저 송출되고 일본어 번역은 별도로 실패한다. `at`은 표시용이고 시간 계산은 별도 단조 시계로 한다.

</details>

## 연결한 뒤 확인할 세 장면

| 장면 | 통과 기준 |
|---|---|
| P5의 일반 발화와 P1의 긴급 지시가 겹친다. | 대기 중인 일반 발화는 긴급 지시 뒤에 남는다. 다른 화자의 지시는 취소되지 않는다. |
| 같은 영어 결과를 받는 P2만 통역을 끈다. | P3와 일본어 청자 P4의 재생은 유지된다. |
| 같은 복제 요청을 첫 PCM 조각 전과 후에 각각 실패시킨다. | 대체 허용·시간 조건을 만족하면 첫 조각 전에는 기본음 1회, 전달 후에는 기본음 0회다. |

[현재 코드의 재생 검사](../../tts-playback.md) · [결정이 더 필요한 사례](09-open-questions.md)

---

← [07 장애 복구와 재시도](07-error-handling.md)　·　[목차](README.md)　·　[09 팀 합의와 실험 항목](09-open-questions.md) →
