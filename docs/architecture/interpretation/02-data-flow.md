# 02 · ①~⑫ 데이터 흐름

[전체 목차](README.md)　·　[아키텍처 그림](architecture.png)　·　[공통 예시](examples.json)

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
