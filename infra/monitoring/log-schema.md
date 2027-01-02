# PP45 오류 코드와 측정 기준

워커의 `PP45`는 처리 범위가 끝난 시점에 기록한다. `timestamp_utc`는 해당 범위가 시작된 시각이다. 같은 발화 ID에서 여러 언어의 합성과 청자별 송출이 겹칠 수 있다. 참여자와 방 ID, 음성·대화·번역문, 경로·토큰과 예외 원문은 새 진단 필드에 넣지 않는다.

| 오류 코드 | 해석과 다음 확인 |
|---|---|
| STT_TIMEOUT, TRANSLATION_TIMEOUT | `timeout_scope=overall`은 발화 전체 제한, `stage`는 해당 모델의 호출 제한이다. 원인을 구별할 수 없으면 unknown이다. 진입 당시 `remaining_budget_ms`와 `stage_timeout_ms`를 비교한다. |
| STT_FAILED, TRANSLATION_FAILED | `cause_type`은 예외 종류다. `upstream_status`가 있으면 모델의 HTTP 응답을 대조한다. 연결 실패만으로 서버가 꺼졌다고 확정할 수 없다. |
| TRANSLATION_EMPTY | 사용할 번역문이 없다. 같은 발화의 인식 결과와 취소 여부를 확인한다. |
| TTS_TIMEOUT, TTS_FAILED | 합성 제한과 첫 조각 도착 여부, 요청·실제 음색, 뒤이은 원음 송출 여부를 확인한다. `tts_budget_ms`는 합성 진입 시 예산이다. |
| TRACK_CHANGED, DELIVERY_FAILED | 송출 도중 트랙 교체 또는 전달 실패다. 재접속·통역 해제 여부와 첫 프레임 수락 시각을 대조한다. |
| UTTERANCE_FAILED, SYNTHESIS_FAILED | 해당 범위에서 예상하지 못한 예외가 전파됐다. 예외 종류와 기존 서비스 오류 시각을 대조한다. |
| ROOM_SESSION_UNAVAILABLE, TOO_MANY_REQUESTS 등 | 백엔드가 반환한 오류 코드다. 요청 제한 또는 5xx만 기록한다. 서비스 코드를 모르면 HTTP_429, HTTP_500 등으로 남긴다. |

## 측정 범위

- `utterance`는 말끝 감지와 STT, `synthesis`는 언어별 번역과 TTS, `delivery`는 청자별 큐와 송출이다. `*_at_ms`는 워커에서 발화 종료를 기준으로 잰 상대 시각이다. 인식과 번역은 [말끝이 확인되기 전에 미리 시작](../../ai-worker/interpretation/design.md)하므로 `stt_start_at_ms`가 `endpoint_at_ms`보다 작을 수 있다. 첫 프레임 수락은 LiveKit SDK까지 확인한 값이다. 기기 재생은 별도 시험이 필요하다.
- [조회 도구](logs.py)는 시작·종료 쌍이 있는 표본만 사용한다. STT와 번역 소요 시간, 합성 시작부터 첫 조각까지, 합성을 맡긴 때부터 재생 준비까지, 큐 대기, 발화 종료부터 첫 프레임 수락까지 각각 n과 p95를 계산한다. 실패까지 측정된 시간도 포함한다. 여러 구간을 합산하지 않는다.
- `utterance`의 `action`, `is_urgent`, `is_cancel`은 말끝이 확인된 뒤의 [긴급·취소 판별](../../docs/features/PP-43.md) 결과이고 `directive_ms`는 판별에 걸린 시간이다. 표시는 켜짐 1, 꺼짐 0이다. `synthesis`의 `is_urgent`는 번역을 시작할 때의 값이고, `active_translations`는 그때 이 방에서 진행 중인 번역 수로 자신도 센다. 긴급한 말의 번역이 밀리는지는 두 값으로 묶어 비교한다.
- 방별 통계는 [DB](../../docs/features/operations.md#observability), 원인 추적은 이 로그로 본다. 겹치는 값은 한 번만 재서 함께 쓴다.

| DB `quality.recorded` | 이 로그 | 관계 |
|---|---|---|
| 말끝 판정 시각 | `endpoint_at_ms` | 같은 값 |
| `total_ms` | 가장 먼저 들은 청자의 `output_attempt_at_ms` | 같은 값 |
| `stage_ms.tts` | `tts_ready_at_ms` - `tts_submit_at_ms`. 실패하면 `tts_end_at_ms` - `tts_submit_at_ms` | 같은 값 |
| `stage_ms.stt`, `stage_ms.translation` | `stt_*_at_ms`, `translation_*_at_ms` | 다른 값. DB는 말끝이 확인된 뒤 더 기다린 시간, 로그는 모델이 일한 시간 |
| 없음 | `first_frame_accepted_at_ms` | 송출 시작 뒤 LiveKit이 첫 프레임을 받은 시각. 로그에만 있다 |

재생하기 전에 복제가 철회되어 기본 목소리로 다시 만든 말은 비교하지 않는다. 다시 만든 음성은 로그의 기준 시각이 발화 종료가 아니고 합성 시각도 남지 않는다.

- `PP45_HTTP`는 요청 ID와 작업명, 상태와 처리 시간을 남긴다. 핸들러에 도달하지 못하면 작업명은 unknown이다. 백엔드 p95는 오류 요청만의 값이다. 전체 요청 지연과 오류율은 시험 도구 또는 [선택 지표](README.md)로 본다.
- `errors`는 오류 코드별 기록 수다. 하나의 발화에서 여러 오류가 발생할 수 있다. 누락값은 0으로 채우지 않는다. 이전 버전의 로그나 잘못된 행은 요약에서 빠진다.
