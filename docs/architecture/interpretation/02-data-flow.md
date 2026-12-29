# 02 · ①~⑫ 데이터 흐름

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

> **참고 · 그림 따라가기**　한 발화가 지나가는 순서와 내부 상태 예시다. [담당별 필수 범위](README.md#start)에서 맡은 구간만 골라 본다.

**구현 원칙**　서버 C는 한 방의 상태와 호출을 관리한다. 세 GPU는 각각 요청을 받아 C에 결과를 돌려준다. GPU끼리 다음 단계로 직접 넘기지 않는다. C 안에서는 파이썬 함수와 데이터 객체를 사용한다. 새 HTTP 서버나 담당자별 서비스는 만들지 않는다. GPU 3대는 그림의 배치안이며 실제 가동 대수와 무관하다.

<a id="flow"></a>

## “확킬하지… 마!”가 세 청자에게 도착하기까지

| 그림 | 실행 위치와 담당 | 입력과 결과 |
|---|---|---|
| ①~③ | 앱 → A → 앱 → B → C · 영민·지호 | A가 권한을 확인해 토큰을 발급한다. 앱이 B에 접속하면 첫 참여자 기준으로 워커를 배정한다. |
| ④ | B → C · 지호 | P1의 `u17`과 P5의 `u16`을 별도 버퍼에 보관한다. P1의 뒷말이 늦어져도 P5를 기다리게 하지 않는다. |
| ⑤⑥ | C ↔ GPU 1 · 지호·상철 | “확킬하지…”는 보류한다. “마!”까지 한 발화로 확정한 원문이 C에 돌아온다. 중간 인식은 후속이다. |
| **⑥과 ⑦ 사이** | **C · 영민** | 이 예시에서 게임 지시 “확킬하지 마!”는 긴급이다. 취소 대상은 없다. P5의 `u16`은 그대로 둔다. |
| ⑦⑧ | C ↔ GPU 2 · 지호·상철 | 영민의 순위에 따라 지호가 영어 1건, 일본어 1건을 요청한다. 영어가 먼저 오면 즉시 다음 단계로 보낸다. |
| **⑨ 직전** | **C · 소희** | P1의 동의·설정·샘플 준비를 확인해 `vs_123`, 대체용 `default_01`을 반환한다. |
| ⑨⑩ | C ↔ GPU 3 · 영민·소희 | 영민이 언어별 번역문과 음색 결정을 요청에 반영한다. GPU 3에서 합성한 PCM이 C로 돌아온다. |
| ⑪⑫ | C → B → 앱 · 영민·지호 | P2·P3는 영어 합성 한 건을 공유한다. P2만 통역을 꺼도 P3와 일본어 P4는 계속 듣는다. |

[서버별 그림 열기](architecture.png) · [단계별 코드 위치](../voice-flow.md) · [입력과 예상 결과](examples.json)

<a id="states"></a>

## 한 발화에서 세 가지 상태를 따로 관리한다

**서버 C 개발안**　일본어 번역이 끝나기 전에 영어 청자가 듣기 시작할 수 있다. 발화 전체에 `playing` 하나만 기록하면 일본어 작업과 개별 청자 취소를 구별할 수 없다.

| 상태를 찾는 키 | 시작과 정상 전이 | 실패·취소·마감 |
|---|---|---|
| 발화 `(room_id, worker_epoch, utterance_id)` | `capturing` → 말끝에서 `recognizing` → 최종 원문 수락 시 `deciding` → 번역 대상을 열면 `dispatched` → 모든 하위 작업 종료 후 `closed` | 순번 발급 전 단절은 버퍼만 폐기한다. 발급 후 인식 실패·무음·취소 전용·대상 없음은 남은 언어를 정리하고 `closed`로 간다. |
| 언어 `(발화 키, segment_seq, target_lang)` | `queued` → `translating` → `voice_pending` → `synthesizing` → 첫 유효 조각에서 `streaming` → 정상 종료 시 `done` | 어느 비종료 상태에서나 `skipped / failed / cancelled / expired`로 끝날 수 있다. 복제 대체만 같은 `synthesizing`에서 시도를 0 → 1로 바꾼다. |
| 청자 `(언어 키, participant_id, listener_sid)` | `waiting` → 읽을 수 있는 버퍼를 받으면 `ready` → 첫 송출에서 `playing` → 마지막 조각 소비 후 `done` | 통역 해제·연결 교체는 이 청자만 `cancelled`. 송출 전 생략·만료는 `skipped / expired`. 도중 끊김은 `failed`. 이미 송출한 구간은 다시 넣지 않는다. |

- **중간 인식**은 `recognizing` 상태를 유지한다. 후속 실험의 `wait`는 번역 작업을 만들지 않는다. 현재는 최종 인식만 호출한다.
- **분배 시점**　말끝에 시작 스냅샷에서 대상 언어와 청자를 먼저 계산한다. 판정 뒤에는 이 집합에서 이탈·해제·권한 상실만 제거하고 남은 언어의 번역을 요청한다. 번역할 청자가 없어도 앞 지시 취소 여부는 확인한다.
- **순번 정리**　말끝에서 확보한 `(sequence, target_lang)`마다 [인계 규칙](03-functions.md#calls)에 따라 `submit` 또는 `skip`을 한 번 선택한다. 처음부터 번역 대상이 아닌 언어는 즉시 `skip`한다. 순번을 부여하기 전에 사라진 발화에는 둘 다 호출하지 않는다. [언어별 인계와 취소](06-runtime.md#handover)는 같은 슬롯 기록을 사용한다.
- **청자와 생산자**　합성 완료 전에도 청자는 재생할 수 있다. 짧은 문장은 합성 완료 시 `ready`가 된다. 허용된 원음 대체는 미청취 청자에게 같은 순번의 `ready`로 넣는다. 이때 언어의 합성 실패 기록은 유지한다. 이미 재생한 원음은 제외한다. 첫 조각은 [재시도 차단 기준](07-error-handling.md#fallback)이며 첫 송출과 구분한다.
- **종료 규칙**　완료한 작업을 다시 열지 않는다. 취소·만료는 사유를 먼저 기록하고 하위 작업을 중단한다. 모든 언어의 생산과 모든 청자의 소비가 끝난 시점에 발화를 닫는다. [동시 도착 처리](06-runtime.md#races)와 [시간 기준](07-error-handling.md#budget)을 따른다.

<details>
<summary>u17 예시에서 P2만 통역을 끈 경우</summary>

1. P1의 원문을 확정하고 `en`과 `ja`를 분리한다. 영어는 P2·P3가 공유하고 일본어는 P4만 듣는다.
2. 영어가 `streaming`일 때 P2는 `ready`, P3는 `playing`일 수 있다. 일본어는 아직 `translating`이다.
3. P2가 끄면 P2만 `cancelled`가 된다. P3의 영어와 P4의 일본어가 모두 끝나야 `u17`이 `closed`가 된다. P2가 다시 켜도 이전 음성을 재생하지 않는다.

</details>

<a id="connections"></a>

## 입장과 연결 유지

| 경로 | 계약 | 상태 |
|---|---|---|
| 방 입장 응답 | `room_id, participant_id, room_token, livekit_token`. 앱은 LiveKit 접속에 `livekit_token`만 쓴다. | [저장소 예시](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/contracts/room.entry.response.json) |
| `POST /api/v1/rooms/{room_id}/livekit-token` | 참가자 인증, 본문 없음. 200에 새 `livekit_token`, 401 토큰 무효, 404 방 없음, 422 동의 필요 | [재발급 경로](https://github.com/kf-jungle/pingpong/blob/0e8fd1af58ea26aaabba844fa21174df3e9f0dc5/backend/src/main/java/com/pingpong/api/call/RoomCallController.java) |
| `PATCH /api/v1/rooms/{room_id}/participants/me/settings` | 변경할 설정만 보낸다는 설계다. 응답을 실제 상태 갱신으로 간주하려면 구현 확인이 필요하다. | 위 기준 커밋에서 **501 미구현** |
| A → Redis → C | A만 기록한다. C는 `room:{room_id}`를 구독한 뒤 `room:{room_id}:state`를 읽고 `room:{room_id}:glossary:v{N}`를 읽는다. | `N = glossary_version` |
| B → C | 동의한 화자의 원본 마이크만 구독한다. 공유 오디오·합성 트랙은 배제한다. 비공개 명령은 공개 원음에 섞이기 전에 분리해야 한다. | `worker.py`에 비공개 명령 분리 관련 PP-36 확인 필요 |
| C → B → 앱 | `interpretation:{listener_id}`를 청자별 권한으로 발행한다. 같은 합성 데이터를 공유해도 읽는 위치와 취소는 독립적이다. | `listener_tracks.py` 기준 |

**방 상태**　`room_id, version, game, map, glossary_version, participants[]`가 스냅샷에 있다. 각 참여자는 `participant_id, number, nickname, speak_lang, listen_lang, interpretation_on, voice_clone_on, voice_sample_id, default_voice_id, transcript_consent`를 가진다. 워커는 사용 필드만 추출한다. 재연결·버전 누락 시 최신 상태를 다시 읽는다. 용어집 조회 실패 시 유효한 이전 용어만 유지한다. 동기화가 불확실하면 복제는 중지한다. 워커 재시작 시 밀린 음성을 폐기한다.

방 설정과 언어별 요청은 [통역 워커 명세](../../api/ai-interface.md), 청자별 송출은 [LiveKit 명세](../../api/livekit-audio.md)를 따른다.

---

← [01 역할과 인계 지점](01-roles.md)　·　[목차](README.md)　·　[03 함수와 파일별 담당](03-functions.md) →
