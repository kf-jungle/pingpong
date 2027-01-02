# AI 인터페이스 명세서

> 팀 노션 문서(2026-12-24 17:55 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

| 항목 | 내용 |
|---|---|
| 버전 | v0.10 (Draft) |
| 최종 수정 | 2026-12-24 |
| 구간 | Spring Boot ↔ Python 워커 ↔ LiveKit, Spring Boot ↔ OpenAI |
| 상태 | 팀 검토 전. 구현과 실행 시험 전 |
| 기준 | 노션 `기술 설계 및 ADR` (2026-12-23 확인) |

**2026.12.24 개정** · 변경 이력(팀 노션)

공통 규칙과 에러 코드는 **메인 API 명세서** 참고. 두 서버의 언어가 다르므로 이 문서는 필드까지 합의 필요.

**필드 표 읽는 법**　타입, 필수 여부, 설명은 2026-12-24에 추가한 제안이며 팀 검토 전이다.

- `O`는 키를 항상 보내고 `X`는 생략할 수 있다. `null`은 타입에 명시한 필드만 허용한다. [연결별 필드 기준](../agreements/fields.md)에서 양쪽 담당자와 값의 범위를 확인한다.
- 구분: "명세"는 이 문서에 이름이 있던 필드, "명세(검토 중)"는 본문에 "제안"이나 "검토 중"으로 적혀 있던 필드, "제안"은 이번에 이름을 붙인 필드다.
- P1·P2 이벤트와 기능의 표는 구현할 때 추가한다.

**v0.8에서 바뀐 것**

| 항목 | v0.7 | v0.8 |
|---|---|---|
| 통역 시작·종료 | Spring Boot가 워커에 HTTP 요청 | 워커가 LiveKit 방에 들어가고, 설정은 Redis에서 읽음 |
| 워커의 웹 서버 | 내부 API 11개 | 없음. 워커는 요청을 보내기만 함 |
| 워커 → Spring Boot | Redis Stream, HTTP | HTTP만 사용. Redis는 Spring Boot만 씀 |
| 채팅 번역, 초대 문구, 방 초안, 용어 변환 | 워커 | Spring Boot가 OpenAI 호출 |
| 에이전트 명령 해석 | 워커 | Spring Boot 내부 모듈 |

## 1. 구조

|  | Spring Boot (서버 A) | Python 워커 (서버 C) |
|---|---|---|
| 하는 일 | 로그인, 권한, 방, 채팅, 용어집, 텍스트 AI, 에이전트 | 발화 종료 판단, 음성 인식, 번역, 음성 합성, 재생 순서 |
| DB | 단독으로 읽고 씀 | 접근하지 않음 |
| Redis | 쓰고 읽음 | 읽기만 함 |
| 음성·자막 | 거치지 않음 | LiveKit에 직접 연결 |
| 받는 HTTP 요청 | 브라우저, 워커, LiveKit webhook | 없음 |

```mermaid
flowchart LR
    S["Spring Boot"] -->|"방 설정 · 용어집"| R[("Redis")]
    R -->|"읽기 · 변경 알림"| W["Python 워커"]
    W -->|"상태 · 품질 · 음성 명령<br/>HTTP"| S
    W <-->|"음성 · 자막"| L["LiveKit"]
    L -->|"입장 · 퇴장<br/>webhook"| S
    W <-->|"추론 요청"| G["GPU 또는 상용 음성 API"]
    S <-->|"텍스트 AI"| B["OpenAI"]
```

**통신 방식**

| 방식 | 방향 | 용도 | 전달 실패 시 |
|---|---|---|---|
| Redis 스냅샷 | Spring Boot → 워커 | 방 상태, 합친 용어집 | 다시 읽기 |
| Redis Pub/Sub `room:{room_id}` | Spring Boot → 워커 | 통화 중 바뀐 설정 | `version`이 건너뛰면 스냅샷을 다시 읽음 |
| 내부 HTTP | 워커 → Spring Boot | 통역·복제 상태와 품질 기록 | 같은 `event_id`로 재전송 |
| 내부 HTTP | 워커 → Spring Boot | 음성 명령과 확인 응답 | 요청은 `event_id`로 중복 제거. 실행은 `command_id`당 한 번 |
| LiveKit | 브라우저 ↔ 워커 | 음성, 자막 | LiveKit 재연결 |
| HTTPS | Spring Boot → OpenAI | 텍스트 AI | `AI_FAILED` |

**공통 약속**

- 내부 API는 외부에 공개하지 않고, 서버 간 토큰을 `Authorization` 헤더로 전송
- 모든 요청에 대기 시간 한도를 둠
- 워커의 HTTP 전송은 통역과 따로 처리. 전송이 늦거나 실패해도 통역은 계속
- 예시 JSON을 파일로 관리해 양쪽 테스트가 같은 파일을 사용

## 2. 통역 단계별 입출력

```mermaid
flowchart LR
    A["화자 음성"] --> V["VAD · 무음 시간"]
    A --> I["중간 STT 가능 시"]
    V --> B["발화 종료 판단"]
    I --> B
    B --> C["STT 확정"] --> D["번역"] --> E["음성 합성"] --> F["청자에게 재생"]
    G["합친 용어집"] --> C
    G --> D
    H["목소리 녹음"] --> E
```

| 단계 | 입력 | 출력 | 모델 상태 |
|---|---|---|---|
| 발화 종료 판단 | 화자별 음성·무음 길이·중간 텍스트(가능 시) | 발화 ID와 경계 | Silero VAD와 한국어 Kiwi 조합 제안 |
| 음성 인식 | 발화 음성, `speak_lang`, 용어 힌트 | 중간 텍스트와 확정 원문 구분 | 재현 후보 Qwen3-ASR 0.6B. 중간 결과 지원 확인 필요 |
| 번역 | 원문, 청자의 `listen_lang`, 게임, 용어, 문체 규칙 | 번역문 | 기존 데모 Qwen3-4B. Gemma 4 E4B와 Qwen 비교 예정 |
| 음성 합성 | 번역문, 목소리 녹음 또는 기본 음성 | 번역 음성 | 기존 데모 Qwen3-TTS 0.6B. Qwen3-TTS 1.7B와 KittenTTS 2 비교 예정 |

**발화 종료 설계 제안**　워커가 화자별 음성에 `utterance_id`를 부여한다. Silero VAD가 감지한 무음 길이와 같은 발화의 중간 STT 결과를 함께 본다. 한국어는 Kiwi로 종결 어미를 확인한다. 중간 텍스트가 늦거나 지원되지 않으면 무음 기준으로 종료하고, 확정 원문만 한 번 번역한다. 무음 임계값과 중간 결과 대기 시간은 측정 후 정한다.

**재현 기준 제안**　12/23 벤치마크 상세(팀 노션)에 기록된 Qwen3-ASR 0.6B와 vLLM 0.36.0rc1 개발판을 같은 L4 환경에서 우선 재현한다. 당시 담당자의 선택이며 팀 채택은 미확인이다. 모델 리비전과 실행 이미지 식별자를 기록하고 중간 인식 지원, 금지 표현 정확도와 지연을 확인한다. 기존 데모는 faster-whisper large-v3-turbo를 사용했다. 벤치마크의 STT 시간만으로 첫 통역음 목표 달성을 판단할 수 없다.

- GPU 할당량이 승인되기 전에는 상용 API(Deepgram, DeepL, ElevenLabs)로 개발하고, 워커의 환경 변수에서 주소만 교체
- LiveKit의 방 이름은 `room_id`, 참여자 `identity`는 `participant_id`와 같은 값 사용
- 어느 마이크의 소리인지로 화자를 구분하므로 동시에 말해도 따로 처리
- 언어가 다르면 원음은 기본으로 끈다 (PRD 3-3). 통역이 꺼져 있으면 원음을 듣는다. `failed`이면 청자 앱이 원음으로 자동 전환하고 알린다. `recovered`이면 장애 전 청취 설정과 음량으로 복원한다. 비공개 명령은 장애 중에도 통역음과 자막에서 뺀다.
- 교전 중 발화는 짧은 브리핑으로, 일상 대화는 회화체로 번역. 위치·방향·인원·행동 주체·순서·시점·금지 지시는 줄이지 않음 (PRD 1-5, 3-3)
- 긴급한 지시는 일반 발화보다 먼저 번역하고 먼저 재생 (PRD 3-1)
- 목표 지연은 발화 종료부터 첫 번역음 재생까지 중앙값 0.7초, p95 1초 이내 (PRD 3-7)
- 화자와 청자의 언어가 같으면 번역과 합성을 건너뜀. 청자는 원음을 들음
- 자막(P1)은 아래 형식을 사용한다. 통역 확인 요청과 역번역은 같은 발화 ID를 참조한다.

<a id="caption-v1"></a>

### 실시간 자막 v1 · PP-87 / PP-83

워커가 LiveKit DataChannel의 `speech.v1` 토픽으로 UTF-8 JSON 객체를 한 패킷에 하나씩 보낸다. 신뢰성 전송을 사용한다. 아래 네 필드는 모두 필수이며 빈 문자열은 허용하지 않는다.

| 필드 | 값 |
|---|---|
| `participant_id` | 원 발화자의 방 참여자 ID. 전송자인 워커의 ID나 닉네임을 넣지 않는다. |
| `utterance_id` | 워커가 정한 발화 ID. 같은 발화의 중간 결과, 확정 원문, 언어별 번역에 같은 값을 쓴다. |
| `stage` | [partial](../../contracts/examples/speech.partial.json) 중간 원문, [final](../../contracts/examples/speech.final.json) 확정 원문, [translation](../../contracts/examples/speech.translation.json) 확정 번역 중 하나 |
| `text` | 해당 단계의 전체 문자열. 앞선 조각에 이어 붙이지 않는다. |

**송신** · 워커는 현재 방에서 해당 발화를 받아도 되는 참여자만 수신자로 지정한다. 수신자가 없으면 보내지 않는다. 번역은 각 청자의 수신 언어 한 가지로만 전달한다. 중간 원문은 생략할 수 있다. 확정 원문만 번역하며 같은 언어이거나 번역에 실패하면 원문만 보낸다. 비공개 명령과 응답은 모든 단계에서 제외한다. 공개 여부를 판단할 수 없으면 보내지 않는다. 명령인지 불확실한 말은 [7장](#voice-command-scope)에서 정한 대로 따른다.

**수신** · 현재 방의 신뢰된 워커가 보낸 해당 토픽만 처리한다. 잘못된 패킷은 버리고 통화는 유지한다. 방 안에서 `(participant_id, utterance_id)`별로 한 줄을 갱신한다. 원문과 번역은 별도로 덮어쓴다. 번역이 먼저 와도 보존하고 확정 원문 뒤에 도착한 중간 원문은 무시한다. 방을 나갈 때 자막을 지운다.

**표시** · 웹과 앱이 같은 자막 상태를 사용한다. 오버레이에는 표시할 결과만 전달한다. 자막을 끄거나 수신에 실패해도 통역음은 유지한다. 자막 본문은 로그나 로컬 저장소에 남기지 않는다. 대화 기록 저장 동의와 역번역 조회는 별도 절차다.

## 3. 통역 시작과 종료

```mermaid
sequenceDiagram
    participant B as 참가자 앱
    participant S as Spring Boot
    participant R as Redis
    participant L as LiveKit
    participant W as Python 워커
    B->>S: 입장 요청
    S->>R: 방 상태, 합친 용어집 저장
    S-->>B: room_token, livekit_token 발급
    B->>L: livekit_token으로 연결
    opt 첫 입장으로 방이 활성화된 경우
        L->>W: 방당 작업 하나 배정
    W->>R: 변경 알림 구독 후 스냅샷 읽기
    W->>L: 방에 연결
    L->>S: 워커 입장 알림 (webhook)
    end
    Note over W: 통역
    L->>W: 방 종료
    Note over W: 방의 임시 기록 삭제
```

- 워커 배정은 LiveKit Agents의 기능 사용. LiveKit이 방마다 자동으로 배정
- 알림을 먼저 구독하고 스냅샷을 읽어야 그사이 바뀐 설정을 놓치지 않음
- 워커가 제때 들어오지 않거나 통화 중 이탈하면 Spring Boot가 입장 제한 시간과 LiveKit webhook으로 감지한다. `interpretation.status`의 `state=failed`를 전달한다. 워커 전체 장애는 `stage=worker`로 구분하는 안을 검토한다. 재배정 후 준비를 확인해야 `recovered`를 알린다.
- 임시방 복귀 후 같은 참여자 ID에 새 연결이 생겨도 이전 연결의 발화를 이어서 재생하지 않는다. 워커는 발화 시작 시점의 연결과 송출 직전 연결을 대조한다. 방 명단에서 화자가 빠지면 LiveKit 연결이 남아 있어도 해당 발화와 대기 음성을 취소한다. 청자가 바뀌면 그 청자에게 보낼 이전 음성만 버린다. 통역음과 대체 원음에 같은 기준을 적용한다.
- 워커가 메모리에서 재생 순서와 취소를 관리한다. 청자 앱은 취소·재접속 시 이전 버퍼를 비우고 지난 지시를 재생하지 않는다. 취소 신호 전달 방식은 통합 시험 전에 정한다.

## 4. Redis (Spring Boot가 쓰고 워커가 읽음)

### 방 상태 `room:{room_id}:state`

첫 참여자의 입장 처리 때 저장하고, 바뀔 때마다 전체를 다시 저장.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `room_id` | string | O | 방 ID | 명세 |
| `version` | integer | O | 변경 번호. 방마다 1씩 증가 | 명세 |
| `game` | string | O | 게임 키 | 명세 |
| `map` | string 또는 null | O | 맵 키. 선택하지 않으면 `null` | 명세 |
| `glossary_version` | integer | O | 지금 사용할 용어집 번호 | 명세 |
| `participants` | object 배열 | O | 참여자 목록 | 명세 |
| `participants[].participant_id` | string | O | 참여자 ID | 명세 |
| `participants[].number` | integer | O | 방 안에서 쓰는 참여자 번호 | 명세 |
| `participants[].nickname` | string | O | 닉네임 | 명세 |
| `participants[].speak_lang` | string | O | 발화 언어 | 명세 |
| `participants[].listen_lang` | string | O | 수신 언어 | 명세 |
| `participants[].interpretation_on` | boolean | O | 통역 사용 여부 | 명세 |
| `participants[].voice_clone_on` | boolean | O | 목소리 복제 사용 여부 | 명세 |
| `participants[].voice_sample_id` | string 또는 null | O | 목소리 샘플 ID. 없으면 `null`이며 기본 음성 사용 | 명세 |
| `participants[].transcript_consent` | boolean | O | 대화 기록 저장 동의 여부 | 명세 |

```json
{
  "room_id": "r_1",
  "version": 1,
  "game": "pubg",
  "map": null,
  "glossary_version": 1,
  "participants": [
    {
      "participant_id": "p_1",
      "number": 1,
      "nickname": "민수",
      "speak_lang": "ko",
      "listen_lang": "ko",
      "interpretation_on": true,
      "voice_clone_on": true,
      "voice_sample_id": "vs_123",
      "transcript_consent": false
    }
  ]
}
```

### 합친 용어집 `room:{room_id}:glossary:v{N}`

공통, 장르, 게임, 방 용어를 Spring Boot가 합친 결과. 용어가 바뀌면 번호를 올려 새로 저장.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `glossary_version` | integer | O | 용어집 번호. 키의 `N`과 같은 값 | 명세 |
| `terms` | object 배열 | O | 합친 용어 목록 | 명세 |
| `terms[].term_id` | string | O | 용어 ID | 명세 |
| `terms[].layer` | string | O | 용어의 출처. `COMMON`(공통), `GENRE`(장르), `MECHANIC`(게임 규칙), `GAME`(게임), `MAP`(맵), `ROOM`(방 용어). 같은 말이면 뒤쪽을 쓴다 | 명세 |
| `terms[].source_text` | string | O | 원래 표현 | 명세 |
| `terms[].source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `terms[].translations` | object(언어 코드별 string) | O | 언어별 번역 표현 | 명세 |

```json
{
  "glossary_version": 1,
  "terms": [
    {
      "term_id": "t_1",
      "layer": "ROOM",
      "source_text": "개피",
      "source_lang": "ko",
      "translations": {
        "en": "one shot",
        "zh": "残血"
      }
    }
  ]
}
```

워커는 메모리에 올려 두고, 발화에 나온 용어와 방 용어 10~25개만 골라 번역에 사용 (PRD 5-2).

### Pub/Sub `room:{room_id}`

스냅샷을 저장한 다음에 알림을 보냄.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `type` | string | O | 알림 종류. 아래 표 참고 | 명세 |
| `version` | integer | O | 스냅샷의 `version`과 같은 변경 번호 | 명세 |
| `data` | object | O | `type`별 필드 | 명세 |

```json
{
  "type": "settings.updated",
  "version": 7,
  "data": {
    "participant_id": "p_1",
    "listen_lang": "ja"
  }
}
```

| 우선순위 | `type` | `data` | 적용 시점 |
|---|---|---|---|
| P0 | `participant.joined`, `participant.left` | 참여자 한 명의 상태 | 즉시 |
| P0 | `settings.updated` | 바뀐 언어, 통역 on/off, 목소리 복제 on/off | 다음 발화 |
| P0 | `glossary.updated` | 새 `glossary_version`. 방의 `game`이나 `map`이 바뀔 때도 보내므로 방 상태를 다시 읽는다 | 다음 발화 |
| P0 | `voice_sample.deleted` | 지울 `voice_sample_id` | 즉시. 메모리의 특징값도 삭제 |
| P0 | `agent.pending_ended` | 끝난 `command_id`, 요청한 참여자, `reply` | 즉시 |

`version`은 방마다 1씩 증가. 워커가 다시 켜졌거나 `version`이 건너뛰면 스냅샷을 다시 읽음. 방이 끝나면 Spring Boot가 두 스냅샷을 삭제.

**`type`별 `data` 필드**

| type | 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|---|
| `settings.updated` | `participant_id` | string | O | 설정을 바꾼 참여자 ID | 명세 |
| `settings.updated` | `speak_lang` | string | X | 바뀐 발화 언어 | 명세 |
| `settings.updated` | `listen_lang` | string | X | 바뀐 수신 언어 | 명세 |
| `settings.updated` | `interpretation_on` | boolean | X | 바뀐 통역 사용 여부 | 명세 |
| `settings.updated` | `voice_clone_on` | boolean | X | 바뀐 목소리 복제 사용 여부 | 명세 |
| `glossary.updated` | `glossary_version` | integer | O | 새 용어집 번호 | 명세 |
| `voice_sample.deleted` | `voice_sample_id` | string | O | 삭제할 목소리 샘플 ID | 명세 |
| `agent.pending_ended` | `command_id` | string | O | 끝난 명령 ID | 명세 |
| `agent.pending_ended` | `participant_id` | string | O | 명령을 요청한 참여자 ID | 제안 |
| `agent.pending_ended` | `reply` | object 또는 null | O | 읽어 줄 문장. `POST /internal/voice-commands` 응답의 `reply`와 같은 형식 | 명세 |

`participant.joined`와 `participant.left`의 `data`는 방 상태의 `participants[]` 항목 하나와 같은 형식이다. `settings.updated`는 바뀐 필드만 보낸다.

## 5. Python 워커 → Spring Boot (HTTP)

| 우선순위 | Method | Path | 설명 | 성공 | 실패 |
|---|---|---|---|---|---|
| P0 | POST | `/internal/ai-events` | 통역 상태, 목소리 복제 상태, 품질 기록 전달 (여러 건) | 204 | 같은 `event_id`로 재전송. 422와 501은 아래 규칙을 따름 |
| P0 | POST | `/internal/voice-commands` | 음성 명령과 확인 응답 전달 | 200 | 응답의 `state`, `code` |

### `POST /internal/ai-events`

요청. 성공하면 본문 없이 204를 반환한다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `events` | object 배열 | O | 보낼 이벤트 목록 | 명세 |
| `events[].event_id` | string | O | 이벤트 ID. 재전송할 때도 같은 값 사용 | 명세 |
| `events[].type` | string | O | 이벤트 종류. 아래 표 참고 | 명세 |
| `events[].room_id` | string | O | 방 ID | 명세 |
| `events[].at` | string(UTC 시각) | O | 이벤트가 발생한 시각 | 명세 |
| `events[].data` | object | O | `type`별 필드 | 명세 |

```json
{
  "events": [
    {
      "event_id": "e_1",
      "type": "voice_clone.status",
      "room_id": "r_1",
      "at": "2026-12-22T12:00:00.000Z",
      "data": {
        "participant_id": "p_1",
        "voice_sample_id": "vs_123",
        "state": "collecting",
        "attempt": 2,
        "reason": "TOO_NOISY"
      }
    }
  ]
}
```

| 우선순위 | `type` | `data` | Spring Boot의 처리 |
|---|---|---|---|
| P0 | `interpretation.status` | 정상·장애·복구, 해당 단계 | 영향받는 사람에게 전달 |
| P0 | `voice_clone.status` | 상태, 시도 횟수, 실패 이유 | 저장 후 본인에게 전달 |
| P0 | `quality.recorded` | 발화 ID, 통역 방향, 단계별 처리 시간과 총시간, 결과, 실패한 단계, 소리 길이, 목소리 종류 | 같은 `event_id`는 한 번만 PostgreSQL에 저장. 없는 방의 기록은 버림 |
| P0 | `playback.recorded` | 발화 ID, 통역 방향, 청자 기기에서 통역음이 처음과 끝까지 들린 때, 화자 기기의 말끝, 시계 오차, 재지 못한 이유, 기기 종류와 배포 버전 | 같은 `event_id`는 한 번만 PostgreSQL에 저장. 없는 방의 기록은 버림 |
| P1 | `utterance.finalized` | 발화 번호, 화자, 말하기 시작한 시각, 원문, 언어별 번역문, 들은 사람별 언어 | 통역 확인 요청에 쓰려고 Redis에 30분 보관. 없는 방, 나간 사람, 지금 안내에 동의하기 전에 한 말은 버림 |
| P2 | `glossary.candidate` | 반복해서 나온 미등록 은어 | 브라우저에 제안 카드로 전달. 확인 전에는 저장하지 않음 |

**`type`별 `data` 필드**

| type | 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|---|
| `interpretation.status` | `participant_ids` | string 배열 | O | 영향받는 참여자 ID 목록. Spring Boot가 전달할 대상 | 제안 |
| `interpretation.status` | `state` | string | O | `ok`, `failed`, `recovered` | 명세 |
| `interpretation.status` | `stage` | string 또는 null | O | 문제가 생긴 단계. `stt`, `translation`, `tts`. 정상이면 `null`. 워커 미입장·이탈은 Spring Boot가 감지하므로 보내지 않음 | 명세 |
| `voice_clone.status` | `participant_id` | string | O | 목소리 샘플을 등록한 참여자 ID | 명세 |
| `voice_clone.status` | `voice_sample_id` | string | O | 목소리 샘플 ID | 명세 |
| `voice_clone.status` | `state` | string | O | `collecting`, `ready`, `failed` | 명세 |
| `voice_clone.status` | `attempt` | integer | O | 시도 횟수. 1~5 | 명세 |
| `voice_clone.status` | `reason` | string 또는 null | O | 마지막 시도의 실패 사유. 없으면 `null`. `TOO_NOISY` 외의 값은 미정 | 명세 |
| `quality.recorded` | `utterance_id` | string | O | 발화 ID. 수신 언어가 여러 개면 언어마다 이벤트를 따로 보냄 | 명세(검토 중) |
| `quality.recorded` | `source_lang`, `target_lang` | string | O | 말한 언어와 통역한 언어 | 제안 |
| `quality.recorded` | `speech_ended_at` | string(UTC 시각) | O | 실제 말끝에 해당하는 마지막 음성 프레임의 추정 시각 | 명세(검토 중) |
| `quality.recorded` | `endpoint_detected_at` | string(UTC 시각) | O | 발화 종료를 판정한 시각 | 명세(검토 중) |
| `quality.recorded` | `stage_ms` | object | O | 단계별 처리 시간(밀리초). 0 이상 | 제안 |
| `quality.recorded` | `stage_ms.stt` | integer 또는 null | O | 말끝이 확인된 뒤 음성 인식을 더 기다린 시간. 그 전에 미리 끝냈으면 0, 결과가 없으면 `null` | 제안 |
| `quality.recorded` | `stage_ms.translation` | integer 또는 null | O | 인식 결과가 나온 뒤 번역을 더 기다린 시간. 그 전에 미리 끝냈으면 0, 결과가 없으면 `null` | 제안 |
| `quality.recorded` | `stage_ms.tts` | integer 또는 null | O | 합성을 맡긴 때부터 재생할 만큼 모일 때까지 걸린 시간. 실패했으면 실패할 때까지, 실행하지 않았으면 `null` | 제안 |
| `quality.recorded` | `total_ms` | integer 또는 null | O | 말끝 추정 시각부터 워커가 첫 소리를 내보낸 때까지의 시간(밀리초). 내보내지 않았으면 `null`. `result`가 `interpreted`면 필수. 청자 기기까지의 전송과 재생은 빠져 있음 | 제안 |
| `quality.recorded` | `result` | string | O | 청자가 들은 것. `interpreted`(통역음), `original`(늦게 대신 들려준 원음), `live`(실시간 원음), `skipped`(내보내지 않음) | 제안 |
| `quality.recorded` | `failed_stage` | string 또는 null | O | 실패한 단계. `stt`, `translation`, `tts`. 모두 성공하면 `null` | 제안 |
| `quality.recorded` | `audio_ms` | integer 또는 null | X | 인식에 보낸 소리 길이(밀리초). 말 앞뒤의 조용한 구간도 들어 있음 | 제안 |
| `quality.recorded` | `voice` | string 또는 null | X | 내보낸 통역음의 목소리. `clone`(복제), `default`(기본). 통역음을 내보내지 않았으면 `null` | 제안 |
| `playback.recorded` | `utterance_id` | string | O | 발화 ID. `quality.recorded`와 같은 값 | 현재 구현 |
| `playback.recorded` | `listener_ref` | string | O | 같은 통화에서 청자를 구분하는 값. 통화마다 새로 만드는 임의 값이며 참여자 ID가 아니다 | 현재 구현 |
| `playback.recorded` | `source_lang`, `target_lang` | string | O | 말한 언어와 통역한 언어 | 현재 구현 |
| `playback.recorded` | `status` | string | O | `played`(소리가 남), `not_played`(답은 왔지만 소리가 나지 않음), `unmatched`(어느 말의 소리인지 정할 수 없음), `unreported`(답이 없음) | 현재 구현 |
| `playback.recorded` | `reason` | string 또는 null | O | `not_played`: `blocked`, `muted`, `silent`, `send_failed`. `unreported`: `unsupported`, `timeout`, `disconnected`, `closed`, `error`. `played`와 `unmatched`는 `null` | 현재 구현 |
| `playback.recorded` | `device_speech_end_ms` | integer 또는 null | O | 화자 기기에서 말이 끝난 때. 워커에 닿기 전이라 보통 음수. 모르면 `null` | 현재 구현 |
| `playback.recorded` | `endpoint_ms`, `output_ms` | integer | O | 워커가 말끝을 판정한 때와 통역음을 내보내기 시작한 때. 0 이상 | 현재 구현 |
| `playback.recorded` | `first_sound_ms` | integer 또는 null | O | 청자 기기의 출력 장치에서 첫 소리가 난 때. `played`일 때만 있다 | 현재 구현 |
| `playback.recorded` | `last_sound_ms` | integer 또는 null | X | 청자 기기에서 통역음이 끝까지 들린 때. `first_sound_ms`보다 빠를 수 없다. 도중에 멈췄거나 끝을 가릴 수 없으면 `null`이고, 이전 워커는 보내지 않는다 | 현재 구현 |
| `playback.recorded` | `clock_error_ms` | integer 또는 null | O | 화자와 청자 기기의 시계를 맞출 때 생기는 최대 오차의 합. 모르면 `null` | 현재 구현 |
| `playback.recorded` | `forced_end` | boolean | O | 너무 길어 중간에 끊은 말이면 `true`. 말끝이 없어 지연을 계산하지 않는다 | 현재 구현 |
| `playback.recorded` | `hidden` | boolean 또는 null | O | 청자의 화면이 가려져 있었는지 | 현재 구현 |
| `playback.recorded` | `client`, `web_version`, `worker_version` | string 또는 null | O | 청자의 운영체제·브라우저 종류, 웹과 워커의 배포 버전. 각각 100자 이하 | 현재 구현 |
| `utterance.finalized` | `utterance_id` | string | O | 발화 ID. 자막과 같은 값 | 현재 구현 |
| `utterance.finalized` | `participant_id` | string | O | 말한 사람의 참여자 ID | 현재 구현 |
| `utterance.finalized` | `started_at` | string(UTC 시각) | O | 말하기 시작한 시각. 말 앞의 조용한 구간부터 센다. 이때 이미 지금 안내에 동의한 사람의 말만 보관 | 현재 구현 |
| `utterance.finalized` | `source_lang` | string | O | 말한 언어 | 현재 구현 |
| `utterance.finalized` | `source_text` | string | O | 받아쓴 원문. 2000자 이하 | 현재 구현 |
| `utterance.finalized` | `translations` | object(언어 코드별 string) | O | 번역에 성공한 언어만. 하나 이상이고 각각 4000자 이하 | 현재 구현 |
| `utterance.finalized` | `listeners` | object(참여자 ID별 언어 코드) | O | 통역을 들은 사람과 그 언어. 말이 시작될 때의 설정이며, 번역에 실패한 언어를 듣는 사람은 뺀다 | 현재 구현 |

`playback.recorded`의 시각은 모두 워커가 추정한 말끝을 0으로 둔 밀리초다.

- 상태는 바로 보내고 품질 기록은 `POST /internal/ai-events`의 `events`에 모아 비동기로 전송한다. 응답 유실 시 같은 `event_id`로 재시도한다.
- **지연 측정 제안**　`quality.recorded`의 `data`에 `utterance_id`, `speech_ended_at`(실제 말끝에 해당하는 마지막 음성 프레임의 추정 시각), `endpoint_detected_at`(종료 판정 시각)을 구분해 기록한다. 두 시각 모두 서버 기준 UTC로 보정한다. 워커 수신 시각으로 화자 기기의 실제 종료 시각을 대체하지 않는다. 화자 기기의 말끝과 청자별 실제 재생은 `playback.recorded`로 잰다. 시계 보정이 안 된 표본은 집계에서 분리한다. 목표와 집계는 ADR §05를 따른다.
- **청자 기기의 재생**　워커가 통역음을 내보내기 직전과 다 내보낸 뒤에 청자 브라우저에 묻고 답을 모아 `playback.recorded`로 보낸다. 발화와 청자마다 한 건이다. 묻고 답하는 형식은 [LiveKit 형식](livekit-audio.md#playback-rpc)에 있다. 워커가 발화 ID와 구간 순번을 앱에 보내던 이전 제안은 쓰지 않는다([이유](../features/PP-25.md#5-의사결정-변경-이력)).
- 이미 처리한 `event_id`는 건너뜀
- 묶음에 형식이 틀린 이벤트가 하나라도 있으면 422, 아직 지원하지 않는 종류가 있으면 501을 반환하고 하나도 처리하지 않음. 이때는 이벤트를 하나씩 나눠 다시 보내고, 그래도 422나 501인 것만 버림
- **청자가 여럿일 때(제안)**　같은 언어로 듣는 청자끼리도 앞 음성을 기다리는 시간이 달라 `total_ms`와 `result`가 다를 수 있다. 가장 먼저 소리를 내보낸 청자의 값을 언어마다 하나만 보낸다. 아무에게도 내보내지 않았으면 한 명이라도 실시간 원음을 들었을 때 `live`, 아니면 `skipped`로 보낸다.
- `endpoint_detected_at`과 `speech_ended_at`의 차이가 100ms 미만이면 너무 길어 중간에 끊은 발화로 보고 지연 계산에서 뺀다.
- Spring Boot가 멈춰 있으면 워커가 최근 이벤트만 메모리에 두고 재전송. 가득 차면 품질 기록부터 버림
- `quality.recorded`와 `playback.recorded`에 음성, 대화 내용, 참여자 ID는 넣지 않음
- `utterance.finalized`는 마지막 언어의 번역이 끝나면 발화마다 한 번 보낸다. 합성과 재생은 기다리지 않는다. 받아쓰지 못했거나 모든 번역이 실패한 발화는 보내지 않는다.
- <a id="recent-utterances"></a>Spring Boot는 글만 Redis의 `room:{room_id}:utterance:{utterance_id}`에 두고, 화자가 나갈 때 지울 발화 번호를 `room:{room_id}:utterances:{participant_id}`에 모은다. 통역이 끝난 시각부터 30분이 지나거나 화자가 방을 나가면 지운다. 같은 `utterance_id`를 다시 받으면 먼저 둔 것을 남긴다. 대화 내용이므로 DB와 로그에는 남기지 않고, 워커는 이 키를 읽지 않는다.
- 방에 들어올 때 필수인 AI 처리 동의에 이 보관과 사용 목적을 적었다. 선택인 대화 기록 동의와는 별개다.

### `POST /internal/voice-commands` (P0)

워커는 호출한 뒤의 말을 글자로 바꿔 전달하고, 해석과 실행은 Spring Boot가 담당. 어디까지를 명령으로 보내는지는 [나누는 규칙](../features/PP-36.md#split)에 있다.

요청. 질문을 들은 뒤 호출어 없이 한 말이면 앞에서 받은 `command_id`를 함께 전송하고, 나머지는 `null`.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `event_id` | string | O | 요청 ID. 같은 발화를 재전송할 때는 같은 값 사용 | 명세 |
| `command_id` | string 또는 null | O | 되묻기에 대한 답일 수 있으면 앞에서 받은 명령 ID. 호출어가 있었거나 호출어만 부른 뒤 이어서 한 말이면, 질문을 기다리는 중이어도 `null` | 명세 |
| `room_id` | string | O | 방 ID | 명세 |
| `participant_id` | string | O | 명령을 요청한 참여자 ID | 명세 |
| `lang` | string | O | 발화 언어 | 명세 |
| `text` | string | O | 호출어와 이어진 대화를 뺀 명령. 되묻기 뒤에는 말의 첫 문장이며 답이 아닐 수 있음 | 명세 |

```json
{
  "event_id": "e_7",
  "command_id": null,
  "room_id": "r_1",
  "participant_id": "p_1",
  "lang": "ko",
  "text": "소리 반으로 줄여 줘"
}
```

응답

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `command_id` | string | O | 명령 ID | 명세 |
| `state` | string | O | 처리 상태. 7장의 "처리 상태" 참고 | 명세 |
| `code` | string 또는 null | O | 실패했을 때의 에러 코드 | 명세 |
| `reply` | object 또는 null | O | 요청자에게 읽어 줄 말. 없으면 `null` | 명세 |
| `reply.text` | string | O | 읽어 줄 문장 | 명세 |
| `reply.lang` | string | O | 문장의 언어 | 명세 |

```json
{
  "command_id": "cmd_1",
  "state": "clarifying",
  "code": null,
  "reply": {
    "text": "누구 소리를 줄일까요?",
    "lang": "ko"
  }
}
```

- `reply`는 요청자에게 읽어 줄 문장. 워커가 음성으로 합성해 요청자에게만 재생. 읽을 말이 없으면 `null`
- 브라우저가 실행하는 명령은 `client.command_result`를 받은 뒤 응답. 3초 안에 오지 않으면 `RESULT_UNKNOWN`
- `state`가 `clarifying`이나 `needs_confirm`이면, 워커는 그 뒤에 시작한 그 사람의 말에서 첫 문장을 답으로 전송하고 나머지는 통역
- <a id="voice-command-not-found"></a>그 문장이 답이 아니면 `code: "COMMAND_NOT_FOUND"`, `reply: null`을 담고 `state`는 그대로 둔다. 서버는 요청을 받고 1초 안에 응답한다. 말이 끝난 때부터 1.5초 안에 받으면 워커는 말 전체를 통역하고 질문을 계속 기다린다. 늦거나 응답이 200이 아니면 첫 문장이 세 낱말 이상일 때만 말 전체를 통역한다. 아니면 첫 문장을 통역하지 않고 요청자에게 알린다
- “핑퐁아”만 부른 뒤 `command_id` 없이 보낸 말도 `COMMAND_NOT_FOUND`를 1.5초 안에 받으면 통역한다. 늦으면 통역하지 않고 명령을 알아듣지 못했다고 요청자에게 알린다
- 질문을 기다리는 중에 `command_id`가 `null`인 말을 받으면 서버는 먼저 답인지 보고, 답이 아니면 앞의 질문을 끝내고 새 명령으로 처리한다. 워커도 이 말을 보낼 때 앞의 질문을 잊는다
- 이미 끝난 질문에 답하면 `state`는 `cancelled`, `code`는 `CONFIRM_EXPIRED`. 말하는 사이에 질문이 끝난 경우다. 워커는 첫 문장이 세 낱말 이상이면 말 전체를 통역한다. 아니면 첫 문장을 통역하지 않고, 확인 시간이 지났고 통역되지 않았다고 요청자에게 알린다
- 명령이 실패해도 HTTP 200이며 `state`와 `code`로 구분. 200이 아니면 워커는 처리하지 못했다고, 10초 안에 응답이 없으면 결과를 확인하지 못했다고 요청자에게만 말한다. 연결이 끊기면 같은 `event_id`로 한 번만 다시 보낸다
- 화면에서 먼저 답했거나 10초 동안 답이 없으면 `agent.pending_ended`를 받아 다시 통역. 알림을 받지 못해도 워커는 질문을 받고 12초 뒤부터 다시 통역
- 같은 `event_id`는 한 번만 처리한다. 다시 받으면 앞의 응답을 돌려준다. 같은 발화를 재시도할 때는 같은 `event_id`를 사용하고, 새 명령과 확인 발화에는 새 `event_id`를 부여한다.

## 6. 텍스트 AI (Spring Boot → OpenAI)

모델은 `TEXT_AI_MODEL`, 키는 `OPENAI_API_KEY`로 정한다. 둘 중 하나라도 비우면 호출하지 않고 `AI_FAILED`로 답한다. 요청과 응답이 OpenAI에 저장되지 않게 `store: false`로 보내고, 8초 안에 답이 없으면 실패로 처리한다. 초대 링크, 참여자, 토큰은 보내지 않는다.

<a id="ai-daily-limit"></a>**하루 횟수**　방 초안, 초대 문구, 용어 뜻 변환을 합쳐 한 사람이 하루에 100번까지 쓴다. 회원 ID 또는 게스트 ID로 세고, 한국 시간 자정에 새로 센다. AI를 부르기 직전에 Redis `ai_usage:{날짜}:{ID}`를 1 늘리며, 키는 만든 뒤 이틀이 지나면 지워진다. 넘으면 AI를 부르지 않고 429 `AI_LIMIT_REACHED`로 답한다. 사용자가 누르지 않아도 부르는 채팅 번역은 만들 때 따로 정한다.

Spring Boot 안에서 처리하므로 서버 간 API 없음. 브라우저가 쓰는 API는 **REST API 명세서** 참고.

| 우선순위 | 기능 | 호출 경로 | AI에 보내는 것 | AI에서 받는 것 | 실패 시 |
|---|---|---|---|---|---|
| P0 | 방 설정 초안 | `POST /rooms/draft` | 문장 | 방 이름, 게임, 맵, 정원, 공개 범위 | `AI_FAILED`, `CONSENT_REQUIRED`, `AI_LIMIT_REACHED` |
| P0 | 초대 문구 | `POST /rooms/{room_id}/invite-message` | 방 이름, 게임, 언어, 말투 | 문구 | `AI_FAILED`, `AI_LIMIT_REACHED` |
| P0 | 채팅 번역 | `POST /channels/{channel_id}/translations` | 메시지 여러 건, 언어, 게임 | 번역문, 실패한 메시지 | 메시지별 `failed` |
| P0 | 용어 뜻 변환 | `POST /rooms/{room_id}/glossary/preview` | 용어, 모국어 뜻, 게임, 언어 목록 | 언어별 표현 | `AI_FAILED`, `AI_LIMIT_REACHED`. 직접 입력으로 등록 |
| P1 | 역번역 | `POST /rooms/{room_id}/utterances/{utterance_id}/reports` | 확인을 요청받은 발화 하나의 원문과 번역문, 게임 이름 | 역번역, 잘못 전달된 것으로 보이는 게임 은어와 뜻 후보 | `UTTERANCE_EXPIRED`, `AI_FAILED`, `AI_LIMIT_REACHED` |
| P1 | 미등록 게임 초안 | `POST /games/drafts` | 게임 이름, 고를 수 있는 용어 팩 | 팩별 점수, 부족한 용어 | 공통 팩만 연결 |
| P0 | 비공개 음성 명령 해석 | `POST /internal/voice-commands` | 발화와 권한 범위 | 명령, 인자, 확인 요청 | `AI_FAILED` |
| P1 | 입력창·슬래시 명령 해석 | `POST /agent/messages` | 문장, 방 상태, 쓸 수 있는 명령 | 명령과 인자, 되묻기 | `AI_FAILED` |
| P2 | 기록 기반 질의응답 | 음성 명령, `POST /agent/messages` | 질문, 동의한 대화 기록 | 답, 근거가 된 발화 | 확인되지 않는다고 안내 |

**P0 기능의 입출력 필드**　이 문서에는 필드 이름이 없어 모두 제안이며, REST 요청·응답 초안과 이름을 맞췄다.

방 설정 초안

| 방향 | 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| 입력 | `text` | string | O | 원하는 방을 설명한 문장 |
| 출력 | `name` | string | O | 방 이름. 문장에 이름으로 쓸 말이 없으면 적은 문장 |
| 출력 | `game` | string 또는 null | O | 게임 키. 문장에서 찾지 못하면 `null` |
| 출력 | `map` | string 또는 null | O | 맵 키. 문장에서 찾지 못하면 `null` |
| 출력 | `capacity` | integer 또는 null | O | 정원. 문장에서 찾지 못하면 `null` |
| 출력 | `visibility` | string 또는 null | O | `public`, `private`. 문장에서 알 수 없으면 `null` |

초대 문구

| 방향 | 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| 입력 | `room_name` | string | O | 방 이름 |
| 입력 | `game` | string | O | 게임 이름. 키가 아니라 `리그 오브 레전드`처럼 보냄 |
| 입력 | `lang` | string | O | 문구를 만들 언어 |
| 입력 | `tone` | string | O | 말투. `friendly`, `plain` |
| 출력 | `text` | string | O | 초대 문구 |

채팅 번역

| 방향 | 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| 입력 | `messages` | object 배열 | O | 번역할 메시지 목록 |
| 입력 | `messages[].message_id` | string | O | 메시지 ID |
| 입력 | `messages[].text` | string | O | 원문 |
| 입력 | `messages[].lang` | string | O | 원문의 언어 |
| 입력 | `lang` | string | O | 번역할 언어 |
| 입력 | `game` | string 또는 null | O | 게임 키. DM처럼 게임이 없으면 `null` |
| 출력 | `items` | object 배열 | O | 요청한 순서대로 정렬한 결과 |
| 출력 | `items[].message_id` | string | O | 메시지 ID |
| 출력 | `items[].status` | string | O | `ok`, `failed` |
| 출력 | `items[].text` | string 또는 null | O | 번역문. 실패하면 `null` |

용어 뜻 변환

| 방향 | 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| 입력 | `source_text` | string | O | 원래 표현 |
| 입력 | `source_lang` | string | O | 원래 표현의 언어 |
| 입력 | `meaning` | string | O | 모국어로 쓴 뜻 |
| 입력 | `game` | string | O | 게임 키 |
| 입력 | `target_langs` | string 배열 | O | 변환할 언어 목록 |
| 출력 | `translations` | object(언어 코드별 string) | O | 언어별 번역 표현 |

비공개 음성 명령 해석의 필드는 7장의 "해석 입력 예시"와 "해석 결과 예시"에 있다.

- AI가 만든 값은 Spring Boot가 형식과 범위를 다시 검사한 뒤 사용. 게임과 정원도 여기서 확인
- 채팅의 멘션(`<@u_2>`)은 번역하지 않고 유지
- 채팅 번역 결과는 Spring Boot가 저장해 재사용
- 용어 팩은 점수가 기준값(PRD 예시 0.70) 이상일 때만 연결

## 7. 에이전트

**1/6 필수(P0)**　팀원별 음량 조절, 원음 청취 전환, 방 코드 조회, 방 전용 용어 교정 네 가지다. 워커가 명령을 인식해 내부 HTTP로 전달한다. Spring Boot가 해석과 권한을 확인하고 실행을 조정한다. 개인 청취 설정은 요청자 앱에서만 적용하고 방 코드는 조회 권한을 확인하고 현재 유효한 6자리를 요청자에게만 알려 준다. 미발급 시 자동 발급 없이 본인에게 안내하는 안을 제안한다. 조회 권한의 기본값은 방장이다. 용어 교정은 권한과 명시적인 승인을 확인한 뒤 이 방의 다음 발화부터 반영한다.

| 명령 | 예시 발화 | 인자 | 실행 위치 | 권한 | 확인 |
|---|---|---|---|---|---|
| `set_volume` | "Alex 목소리 절반으로 줄여 줘" | `target_participant_id`, `mode`, `value` | 브라우저 | Participant | - |
| `set_muted` | "3번 잠깐 뮤트해 줘" | `target_participant_id`, `muted` | 브라우저 | Participant | - |
| `set_original_audio` | "일본어 원음도 같이 들려줘" | `lang`, `on` | 브라우저 | Participant | - |
| `get_invite_code` | "우리 방 코드 알려줘" | 없음 | Spring Boot | `room_code_view` (기본 방장) | - |
| `upsert_room_glossary` | "눕혔다는 처치가 아니라 기절이야" | `source_text`, `source_lang`, `meaning` | Spring Boot | 등록은 Participant, 수정은 `glossary_edit` (기본 참여자 모두) | O |
| `create_room` | "배그 듀오 방 만들어 줘" | `name`, `game`, `map`, `capacity`, `visibility` | 브라우저 | Participant, 방 밖에서는 User | O |
| `set_listen_lang` | "영어로 들을래" | `listen_lang` | 브라우저 | Participant | - |
| `invite_friend` | "미나 초대해 줘" | 친구 | Spring Boot | 회원인 Participant | O |
| `remove_participant` | "민재 내보내 줘" | 참여자 | Spring Boot | 방장 | O |
| `change_game` | "게임 발로란트로 바꿔 줘" | 게임 | Spring Boot | 방장 | O |

**명령별 인자**

| 명령 | 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|---|
| `set_volume` | `target_participant_id` | string | O | 음량을 바꿀 참여자 ID | 명세 |
| `set_volume` | `mode` | string | O | `scale`(지금 음량에 대한 비율), `set`(정한 음량으로 맞춤) | 현재 구현 |
| `set_volume` | `value` | integer | O | `scale`이면 비율(%). 50이면 절반. `set`이면 바꾼 뒤의 음량(%). “원래대로”는 100 | 현재 구현 |
| `set_muted` | `target_participant_id` | string | O | 소리를 끄거나 켤 참여자 ID | 현재 구현 |
| `set_muted` | `muted` | boolean | O | 음소거하면 `true`, 해제하면 `false` | 현재 구현 |
| `set_original_audio` | `lang` | string | O | 원음을 들을 언어 | 명세 |
| `set_original_audio` | `on` | boolean | O | 원음 청취 여부 | 명세 |
| `upsert_room_glossary` | `source_text` | string | O | 원래 표현 | 명세 |
| `upsert_room_glossary` | `source_lang` | string | O | 원래 표현의 언어 | 명세 |
| `upsert_room_glossary` | `meaning` | string | O | 모국어로 말한 새 뜻 | 명세 |
| `create_room` | `name`, `game`, `map`, `capacity`, `visibility` | `POST /rooms/draft`의 응답과 같음 | O | 말하지 않은 값은 `null`. 방 안에서는 게임을 되물으므로 `game`이 늘 있다 | 현재 구현 |
| `set_listen_lang` | `listen_lang` | string | O | 들을 언어 | 현재 구현 |

`get_invite_code`는 인자가 없다. 친구 초대, 내보내기, 게임 바꾸기는 서버가 바로 실행하므로 브라우저로 보내는 인자가 없다.

- PRD 3-7의 목표는 말이 끝난 뒤 설정 반영까지 1초 이내다. AI로 해석하는 첫 명령은 1초를 넘을 수 있다(2027-01-02 상철). 되물은 뒤의 답은 AI를 부르지 않고 1초 안에 처리한다
- `upsert_room_glossary`는 모국어 뜻을 받아 언어별 표현으로 바꾼 뒤(6장의 용어 뜻 변환) 확인을 받고 저장
  - “눕혔다를 기절로 통역할까요?”처럼 말한 사람의 언어와 뜻으로 묻는다(2027-01-02 상철). 만들어진 외국어 표현은 화면에만 보여 준다.
  - 말한 사람의 언어를 뺀 세 언어의 번역을 모두 만든다. 하나라도 만들지 못하면 저장하지 않고 그렇게 알린다. 하루 횟수는 묻기 전에 셋을 모두 세고, 모자라면 묻지 않고 `AI_LIMIT_REACHED`로 답한다.
  - 묻는 사이 다른 사람이 같은 용어를 바꿨으면 `TERM_CONFLICT`, 방의 게임이 바뀌었으면 `ROOM_GAME_CHANGED`로 끝내고 전에 쓰던 뜻을 남긴다.
  - 새 용어는 지금 게임에서만 쓴다. 이미 있던 용어면 쓰는 곳을 그대로 둔다.
- `get_invite_code`의 답은 “0, 4, 8, 2, 9, 1”처럼 한 자리씩 읽는다. 코드가 없으면 새로 만들지 않고 없다고 알린다.
- 권한 범위는 `GET /rooms/{room_id}`의 `permissions`와 같은 값을 쓰고 Spring Boot가 확인. 방장이 바꾸는 기능은 P1
- `set_volume`에서 크기를 말하지 않으면 되묻지 않고 바로 조절한다. 줄일 때는 지금 음량의 70%, 키울 때는 130%이며, 비율은 써 보고 조정한다. 대상이 분명하지 않을 때만 되묻는다. 다른 참여자가 한 명뿐인 방에서 이름을 말하지 않으면 되묻지 않고 그 사람에게 적용한다.
- `set_muted`도 대상을 같은 방법으로 정한다. 정해 둔 음량은 그대로 두므로 해제하면 원래 음량으로 돌아온다. 음소거한 사람의 음량을 바꿔도 음소거는 풀리지 않으며, 그때는 아직 음소거 중이라고 함께 답한다. 모두를 한 번에 음소거하거나 자기 마이크를 끄는 명령은 없다.
- `set_original_audio`는 언어마다 켠다. “알렉스 원음도 들려줘”처럼 사람을 말하면 서버가 그 사람의 발화 언어로 바꾸므로, 같은 언어를 쓰는 사람의 원음이 함께 켜진다(2027-01-02 상철). 답도 “영어 원음도 함께 들려드릴게요.”처럼 언어로 말한다.
  - 사람도 언어도 말하지 않으면, 통역해서 듣는 언어가 하나일 때는 그 언어로 하고 둘 이상이면 누구인지 되묻는다. 방에서 아무도 쓰지 않는 언어를 말해도 되묻는다.
  - 듣는 언어와 같은 언어는 이미 원음으로 들으므로 바꾸지 않고 `rejected`, `INVALID_REQUEST`와 함께 그렇게 알린다.
  - 통역을 끄고 원음만 듣는 중이면 비율을 바꿔도 들리는 소리가 그대로다. 그래서 바꾸지 않고 `rejected`, `INVALID_REQUEST`와 함께 지금 상태를 알린다.
  - 통역을 끄거나 원음만 듣는 명령은 없다.

**명령을 듣고 답하는 순서**

1. 사용자가 단축키나 호출어로 호출
2. 워커가 말을 글자로 바꾸고 명령인지 판단. 명령이면 팀 통역음과 자막에서 뺌
3. 워커가 명령을 `POST /internal/voice-commands`로 전달
4. Spring Boot가 해석, 권한 확인, 실행 후 `reply`를 응답
5. 워커가 `reply`를 음성으로 합성해 요청자에게만 재생
6. 완료, 취소, 실패, 시간 초과 모두 명령을 끝내고 다음 말부터 다시 통역함. 실패하면 기존 설정 유지

지금은 앱과 웹 모두 호출어로 부른다. 한국어는 “핑퐁아”, 영어는 “Hey PingPong”이고 일본어와 중국어는 아직 부를 수 없다. 데스크톱 단축키는 [보류했다](../features/PP-36.md#6-미결정-사항-및-보류-사유재검토-조건). 웹은 게임 화면이 앞에 있으면 키 입력을 받지 못한다.

<a id="voice-command-scope"></a>

**비공개 명령이 들리는 범위**　2026-12-30 팀 결정이며 QA에서 써 본 뒤 다시 정한다.

| 나가는 것 | 다른 팀원에게 |
|---|---|
| 마이크에서 바로 가는 원음 | 막지 않는다. 같은 언어 팀원처럼 원음을 듣는 사람에게 들린다. |
| 통역음과 자막 | 호출부터 확인·취소·시간 초과까지 명령과 그 답을 내보내지 않는다. 같은 발화에 이어진 일반 대화는 내보낸다. |
| 응답 | 요청자에게만 전달한다. |

**명령과 대화가 섞인 발화**　“핑퐁아, 소희 목소리 낮춰. 아, 죽었다”에서는 앞의 명령만 빼고 “아, 죽었다”는 통역음과 자막으로 내보낸다. 명령이 섞였다는 이유로 발화 전체를 빼지 않는다. 호출어부터 그 문장의 끝까지를 명령으로, 다음 문장부터 대화로 나눈다([규칙](../features/PP-36.md#split)). 문장부호 없이 이어진 대화는 명령에 묻혀 통역에서 빠진다.

**구현**　워커가 받아쓴 뒤 번역을 시작하기 전에 명령인지 판단한다. 판단이 끝나기 전에는 중간 자막을 보내지 않는다. 되묻는 질문에 대한 답도 명령으로 다룬다. 번역할 사람이 없는 방에서도 명령을 들을 수 있게 받아쓰기는 계속한다. 통역에 실패해 워커가 원음을 다시 보낼 때 명령이 든 말은 이어진 대화까지 보내지 않는다. 소리에서 명령만 잘라낼 수 없기 때문이다.

전체 명령 35개와 상세 확인 절차는 **AI 에이전트 상세 명세**를 참고한다.

<a id="typed-command"></a>

**입력창과 슬래시 명령**　글로 쓴 명령도 음성 명령과 같은 코드가 처리한다. 같은 요청이면 결과도 같다. [설계와 한계](../features/PP-96.md)

| 적는 곳 | `/`로 시작한 글 | 그 밖의 글 |
|---|---|---|
| AI 창 | 명령 | 방 안에서는 명령, 방 밖에서는 방 초안을 만들 문장 |
| 채팅 입력창 | 명령. 채팅에 올리지 않고 결과는 나만 본다 | 늘 채팅. 명령으로 해석하지 않는다 |

| 어디서 | 경로 | 인증 | 쓸 수 있는 명령 |
|---|---|---|---|
| 방 안 | `POST /api/v1/rooms/{room_id}/agent/messages` | `room_token` | 모두. 게스트도 쓴다 |
| 방 밖 | `POST /api/v1/agent/messages` | 로그인 세션 | `create_room`. 나머지는 `rejected`, `INVALID_REQUEST`와 함께 방에 들어간 뒤 쓸 수 있다고 알린다 |

| 요청 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `event_id` | string | O | 요청 ID. 1~64자. 다시 보낼 때는 같은 값을 쓴다. 방 안에서는 같은 값을 10분 동안 한 번만 처리하고 앞의 응답을 돌려준다. 방 밖의 요청은 초안만 만들므로 다시 만든다 |
| `command_id` | string 또는 null | O | 그 질문에 대한 답이면 명령 ID. 새 명령이면 `null` |
| `text` | string | O | 적은 글. 1~200자 |

응답은 [`agent.reply`](websocket.md)의 `data`와 같고, 명령이 실패해도 200이다. `state`와 `code`로 구분한다. 요청 형식이 틀렸을 때만 422다. 방 안에서는 같은 결과가 WebSocket으로도 가므로 화면은 `command_id`로 겹친 것을 거른다. 예시: [요청](../../contracts/agent/message.request.json), [응답](../../contracts/agent/message.response.json), [방 만들기 확인](../../contracts/agent/message.create_room.response.json)

- `/`(일본어 자판의 `／`도 같다)로 시작하면 규칙으로 읽는다. 해석에 AI를 부르지 않고 하루 횟수도 세지 않으며, AI 동의가 없어도 된다. `/방`의 초안(1회)과 `/용어`의 번역(3회)만 AI를 쓰므로 동의와 횟수를 확인한다.
- 그 밖의 글은 음성 명령과 같은 AI로 해석하고 하루 횟수를 센다. 방 안에서는 음성 명령처럼 지금 안내에 동의한 사람의 글만 보낸다. 방 밖에서는 계정의 AI 처리 동의를 본다.
- 모르는 명령이면 `COMMAND_NOT_FOUND`, 꼴이 틀리면 `INVALID_REQUEST`이고 `text`에 까닭이나 쓰는 법을 담는다. 채팅 입력창은 이 두 경우에 글을 입력창에 남긴다.
- 글로 낸 명령의 질문은 60초 동안 답을 기다린다. 말로 낸 명령은 전처럼 10초다. 답이 아닌 글을 적으면 앞의 질문을 끝내고 새 명령으로 처리한다. 말로 낸 명령의 질문을 글로 끝내면 워커에도 `agent.pending_ended`로 알린다.
- 글로 낸 명령의 결과는 소리로 읽지 않는다.

**명령 목록**　`GET /api/v1/agent/commands`(로그인 없이)는 지금 쓸 수 있는 슬래시 명령을 네 언어의 이름과 함께 준다. 이름표는 서버에 하나만 두고 화면의 `/` 목록도 이것으로 그린다. 어느 언어의 이름을 써도 같은 명령이다. [예시](../../contracts/agent/commands.response.json)

| 응답 필드 | 타입 | 설명 |
|---|---|---|
| `commands[].command` | string | 명령 이름 |
| `commands[].names` | object(언어 코드별 string) | `/` 뒤에 적는 이름 |
| `commands[].usage` | object(언어 코드별 string) 또는 null | 이름 뒤에 적는 값의 예. 없으면 `null` |
| `commands[].in_room_only` | boolean | 방 안에서만 쓸 수 있는지 |
| `commands[].host_only` | boolean | 방장만 쓸 수 있는지. 화면은 방장이 아닌 사람의 목록에서 감춘다 |

| 한국어 | 영어 | 일본어 | 중국어 | 같은 명령 |
|---|---|---|---|---|
| `/음량 이름 0~200` | `/volume` | `/音量` | `/音量` | `set_volume` |
| `/음소거 이름` | `/mute` | `/ミュート` | `/静音` | `set_muted` |
| `/음소거해제 이름` | `/unmute` | `/ミュート解除` | `/取消静音` | `set_muted` |
| `/원음 이름이나 언어` | `/original` | `/原音` | `/原声` | `set_original_audio` |
| `/원음끄기 이름이나 언어` | `/original-off` | `/原音オフ` | `/关闭原声` | `set_original_audio` |
| `/코드` | `/code` | `/コード` | `/代码` | `get_invite_code` |
| `/용어 말 = 뜻` | `/term` | `/用語` | `/用语` | `upsert_room_glossary` |
| `/언어 영어` | `/language` | `/言語` | `/语言` | `set_listen_lang` |
| `/방 배그 듀오` | `/room` | `/部屋` | `/房间` | `create_room` |
| `/초대 친구 이름` | `/invite` | `/招待` | `/邀请` | `invite_friend` |
| `/내보내기 이름` | `/kick` | `/キック` | `/踢出` | `remove_participant` |
| `/게임 발로란트` | `/game` | `/ゲーム` | `/游戏` | `change_game` |

<a id="shared-command"></a>

**다른 사람에게 영향을 주는 명령**　실행할 내용을 먼저 보여 주고 확인을 받는다. 먼저 온 답 하나로 끝나므로 승인을 두 번 보내도 한 번만 실행한다. 취소하거나 시간이 지나면 아무것도 바꾸지 않는다.

| 명령 | 되묻는 때 | 확인한 뒤 |
|---|---|---|
| `create_room` | 방 안에서 게임을 말하지 않았을 때 | 방 안이면 지금 방에서 나간다고 함께 묻고, 승인하면 브라우저가 나간 뒤 새 방을 만든다. 방 밖이면 서버는 기다리지 않는다. 화면이 초안을 보여 주고 사용자가 `POST /rooms`로 만든다 |
| `invite_friend` | 이름이 없거나, 맞는 친구가 없거나 둘 이상일 때. 번호를 붙여 다섯 명까지 보여 준다 | 친구에게 초대 카드를 보낸다(R104와 같음). 요청 ID를 명령 ID로 정하므로 두 번 보내지 않는다 |
| `remove_participant` | 이름이 없거나(둘만 있는 방이면 남은 한 사람으로 확인받는다), 방에 없는 이름이거나, 닉네임이 같은 사람이 둘 이상일 때. 번호로 고른 뒤에도 확인을 받는다 | 방에서 내보낸다. 게스트였으면 초대 링크와 방 코드도 바뀐다([참여자 내보내기](p0/room-friend-dm-file.md)와 같음) |
| `change_game` | 지원하는 게임을 말하지 않았을 때. 고를 게임을 번호와 함께 보여 준다 | 방의 게임을 바꾸고 맵은 비운다. 이미 그 게임이면 묻지 않고 그렇게 알린다 |

- 받은 초대 카드로 방에 들어가는 API(R139·R140)가 아직 없다. 생길 때까지 `pingpong.friend-invite-command.enabled`를 꺼 두며, 그동안 목록에 나오지 않고 부르면 `rejected`, `INVALID_REQUEST`와 함께 아직 준비 중이라고 알린다.
- 친구 목록은 OpenAI로 보내지 않는다. 문장으로 적거나 말하면 그 문장에 든 이름만 문장과 함께 간다. 말한 이름과 닉네임을 서버에서 견주고, 글자가 다르면(“미나”와 `Mina`) 번호로 되묻는다.
- 이미 이 방에 있는 친구면 초대하지 않고 그렇게 알린다.
- 내보내기는 잘못 받아쓴 이름을 눈치챌 수 있게 “민재 님을 내보낼까요?”처럼 정한 사람의 닉네임을 다시 말한다. 말로 “응”이라고 답하거나 화면의 버튼을 누르면 내보낸다. “통역해 줘”처럼 다른 말을 하거나 답이 없으면 아무도 내보내지 않는다. 닉네임이 같은 사람이 있으면 AI가 한 명을 골랐어도 번호로 되묻는다.
- 내보내기와 게임 바꾸기는 방장만 쓴다. 방장이 아니면 묻지 않고 `rejected`, `FORBIDDEN`으로 알린다. 확인한 뒤 방을 잠그고 방장인지와 대상이 방에 있는지를 다시 확인한다. 그사이 방장이 바뀌었으면 `FORBIDDEN`, 대상이 나갔으면 `NOT_FOUND`이고 아무것도 바꾸지 않는다.

**되물은 뒤의 답**　“누구 소리를 줄일까요?”라고 물은 뒤에는 AI를 부르지 않고 규칙으로 답을 가려낸다. 말 전체가 번호, 이름, 취소일 때만 답이다.

| 말 | 처리 |
|---|---|
| “2번”, “알렉스”, “소희 님이요”, 용어집의 별명 | 그 사람에게 실행 |
| “취소”, “아니야” | `cancelled`. 아무것도 바꾸지 않음 |
| “3번 뒤에 적!”, “소희야 뒤에 적!”, “1, 2!” | 답이 아님. `state`는 그대로 두고 `code`는 `COMMAND_NOT_FOUND`, `reply`는 `null` |
| 방에 없는 번호 | 같은 질문을 다시 함 |
| 이름이 같은 사람이 둘 이상 | 번호를 알려 주고 번호로 다시 물음 |
| 10초 동안 답이 없음 | `agent.pending_ended`를 보내고 끝냄. 그 뒤의 답에는 `CONFIRM_EXPIRED` |

닉네임이 `Alex`여도 받아쓴 글에는 “알렉스”로 적힌다. 그래서 질문을 들려주는 동안 닉네임마다 말로 부르는 이름을 AI로 만들고, 답은 닉네임과 그 이름에 비교한다. 이름이 준비되지 않았으면 기다리지 않고 닉네임과 번호로만 가린다. 그때 “알렉스”라고 답하면 답이 아닌 말로 보고 통역한다. 질문은 그대로 남는다.

용어를 저장해도 되는지 물은 뒤에도 같은 방법으로 가린다. 말 전체가 “응”, “네”, “바꿔 줘” 같은 승낙이면 저장하고, “아니”, “취소”, “하지 마”면 그만둔다. 급할 때 내는 “어!”와 방향을 말하는 “right”는 승낙으로 보지 않는다. 답이 아닌 말에는 `needs_confirm`과 `COMMAND_NOT_FOUND`로 답하고 통역한다.

질문을 기다리는 중에 `command_id` 없이 온 말은 먼저 답인지 보고, 답이 아니면 앞의 질문을 끝내고 새 명령으로 처리한다.

되물은 질문과 처리한 `event_id`는 서버 메모리에 둔다. 서버가 다시 켜지면 질문을 잊고 `CONFIRM_EXPIRED`로 답한다. 서버를 여러 대로 늘리면 다시 정한다.

**OpenAI로 보내는 값**　명령의 글, 명령한 사람을 뺀 방 참여자의 번호, 닉네임, 용어집에 등록한 별명만 보낸다. 지금 동의 안내에 동의하지 않은 사람은 닉네임과 별명 없이 번호만 보낸다. 용어 명령이면 확인을 기다리는 동안 원래 표현, 뜻, 게임을 번역에 보낸다. 참여자 ID, 회원 ID, 방 이름, 음성, 답할 차례에 한 말은 보내지 않는다.

```json
{
  "command": "알렉스 소리 반으로 줄여 줘",
  "players": "2 Alex | 찬영\n3 민수"
}
```

**받는 값**　AI는 아래 값만 고르고, 서버가 번호와 범위를 다시 확인한 뒤 명령의 인자로 바꾼다.

| 필드 | 값 |
|---|---|
| `action` | `SET_VOLUME`, `MUTE`, `UNMUTE`, `ORIGINAL_ON`, `ORIGINAL_OFF`, `INVITE_CODE`, `SET_TERM`, `CREATE_ROOM`, `LISTEN_LANGUAGE`, `INVITE_FRIEND`, `REMOVE_PLAYER`, `CHANGE_GAME`, `NONE`(맞는 명령 없음) |
| `target` | `PLAYER`(한 사람), `UNSAID`(누구인지 말하지 않음. 언어만 말한 때도), `UNKNOWN`(모르는 이름이거나 둘 이상) |
| `number` | 대상의 참여자 번호 |
| `change` | `QUIETER`, `LOUDER`, `EXACT`. `SET_VOLUME`이 아니면 `null` |
| `percent` | 말한 크기(%). 말하지 않았거나 `SET_VOLUME`이 아니면 `null` |
| `language` | “일본어 원음”처럼 언어로 말했을 때나 `LISTEN_LANGUAGE`에서 고른 언어. `KOREAN`, `ENGLISH`, `JAPANESE`, `CHINESE`. 나머지는 `null` |
| `word` | `SET_TERM`에서 뜻을 말한 낱말. 명령에 그대로 있는 글자가 아니면 서버가 쓰지 않는다 |
| `meaning` | `SET_TERM`에서 말한 뜻. 뜻을 말하지 않았으면 `null`이고 명령으로 보지 않는다 |
| `friend` | `INVITE_FRIEND`에서 부를 친구의 이름. `word`처럼 명령에 그대로 있는 글자만 쓴다 |
| `game` | `CHANGE_GAME`에서 바꿀 게임의 키. 지원하는 게임이 아니거나 말하지 않았으면 `null` |

`target`과 `number`는 사람을 고르는 명령(음량, 음소거, 원음, `REMOVE_PLAYER`)에서만 채운다. `CREATE_ROOM`이면 같은 문장으로 방 초안을 한 번 더 만든다. 하루 횟수도 한 번 더 센다. 워커가 기다리는 10초를 넘기지 않게 4초까지만 기다린다.

되물을 때는 참여자 목록(`players`)만 다시 보내고, 번호마다 말로 부르는 이름을 받는다. 답할 차례에 한 말은 보내지 않는다. 첫 해석을 기다리는 사이에 동의를 거둔 사람이 있을 수 있어, 보내기 바로 전에 동의를 다시 확인한다.

**처리 상태**

| `state` | 의미 |
|---|---|
| `done` | 실행 완료 |
| `clarifying` | 되묻고 답을 기다림 |
| `needs_confirm` | 요청한 사람의 확인을 기다림 |
| `rejected` | 권한 없음, 값 오류 |
| `cancelled` | 거절, 새 명령, 시간 초과 |
| `failed` | 실행 실패 또는 결과 확인 불가 |

### 안전 규칙

- 요청한 사람은 LLM이 정하지 않음. 음성은 마이크 트랙, 입력창은 로그인 정보로 서버가 확인
- LLM이 만든 인자는 Spring Boot가 형식과 권한을 다시 검사
- 같은 `command_id`는 한 번만 실행
- 다른 사람에게 영향을 주는 명령은 확인 후 실행
- 명령과 답은 요청자 외의 참여자에게 전달하지 않음
- 에이전트가 느리거나 실패해도 통역은 계속

## 8. 장애 시 동작 (목표)

| 멈춘 곳 | 유지되는 것 | 멈추는 것 | 복구 |
|---|---|---|---|
| Python 워커 | 원음 통화, 채팅 | 통역 | 방에 다시 들어가 스냅샷을 읽고 재개. 밀린 음성은 버림 |
| GPU | 원음 통화, 채팅 | 통역 | 상용 음성 API로 주소 교체 |
| Spring Boot | 진행 중인 통화와 통역 (마지막 설정) | 입장, 채팅, 명령 | 워커가 최근 이벤트를 재전송 |
| Redis | 통화, 통역 (마지막 설정) | 바뀐 설정 반영 | 스냅샷 다시 읽기 |
| OpenAI | 통화, 통역 | 채팅 번역, 방 초안, 에이전트 | 다시 시도, 직접 입력 |

## 9. 미정

- 음성 인식 재현 결과 및 팀 채택 여부, 번역·음성 합성 비교 결과 (§2)
- 요청별 대기 시간 한도 (측정 후 결정)
- 교전 중 발화와 일상 대화를 구분하는 방법
- 워커가 들어오기를 기다리는 시간
- 외부 HTTPS와 내부 Redis·LiveKit·Spring Boot·GPU 경로별 실제 포트 및 연결 확인. 인프라 문서의 통신 표를 따른다.
- 워커 상태 확인(heartbeat) 방법. Redis는 Spring Boot만 쓰므로 워커가 HTTP로 알려야 함
- QA에서 명령하는 원음이 거슬리면 막는 방법, 일본어와 중국어의 호출어, 데스크톱 단축키를 워커에 알리는 방법 ([PP-36 6절](../features/PP-36.md#6-미결정-사항-및-보류-사유재검토-조건))
- 상용 API로 보내는 데이터의 범위(음성, 발화)와 약관 표시. 음성 명령과 참여자의 닉네임, 별명은 정함 (§7)
- 목소리 특징값의 저장 위치와 보관 기간, 업로드한 녹음의 길이·소음을 검사하는 위치
