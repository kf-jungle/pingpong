# 통화 설정·개인 명령·공유 상태

[공통값](README.md) · [14 명령](#p14) · [16 설정](#p16) · [18 코드·용어](#p18) · [19 발화·명령](#p19) · [E07 방 상태](#state)

<a id="p16"></a>

## 16 통화 설정과 음색 변경

| 웹 → 처리자 | 경로 | 본문 | 200 응답 |
|---|---|---|---|
| 기기 → 지호 | R034 `PATCH /rooms/{room_id}/participants/me/settings` | [설정 변경](#patch) | [현재 설정](#settings) |
| 기기 → 소희 | `PUT /rooms/{room_id}/participants/me/voice-sample` | [샘플 선택](#selection) | [선택 결과](#selected) |

[기존 결정](../../decisions/README.md)에 따라 R034는 `voice_clone_on`을 받지 않습니다. 예를 들어 `{"listen_lang":"ja"}`만 보내면 다른 값은 그대로 둡니다. [설정 요청](../../../contracts/room/settings.request.json) · [설정 응답](../../../contracts/room/settings.response.json) · [워커 알림](../../../contracts/redis/settings.updated.json) · [선택 요청](../../../contracts/voice/bind.request.json) · [선택 응답](../../../contracts/voice/bind.response.json)

<a id="patch"></a>

### R034 요청 · 세 필드 중 하나 이상

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `speak_lang` | string | 선택 | 사용자 | 발화 언어. 생략하면 유지 |
| `listen_lang` | string | 선택 | 사용자 | 수신 언어. 생략하면 유지 |
| `interpretation_on` | boolean | 선택 | 사용자 | 통역 사용 여부. 생략하면 유지 |

<a id="settings"></a>

### R034 응답과 R024 my_settings

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `speak_lang` | string | 필수 | 지호 | 현재 발화 언어 |
| `listen_lang` | string | 필수 | 지호 | 현재 수신 언어 |
| `interpretation_on` | boolean | 필수 | 지호 | 현재 통역 여부 |
| `voice_clone_on` | boolean | 필수 | 소희 | 음색 변경 결과를 읽어서 반환 |

<a id="selection"></a>

### 샘플 선택 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `voice_clone_on` | boolean | 필수 | 사용자 | 끌 때는 `{"voice_clone_on":false}`. 동의와 샘플은 보존 |
| `voice_sample_id` | string | 조건 | 소희 | 켤 때만 본인 소유의 준비된 ID 필수. 누락 시 422 |
| `grant_voice_consent` | boolean | 조건 | 사용자 | 켤 때 기존 동의가 없으면 명시적 승인 후 `true` 필요. 생략은 동의 부여 안 함 |

<a id="selected"></a>

### 샘플 선택 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `voice_sample_id` | string 또는 null | 필수 | 소희 | 연결된 샘플이 없으면 `null` |
| `voice_clone_on` | boolean | 필수 | 소희 | 적용된 값 |
| `state` | string | 필수 | 소희 | `none`, `collecting`, `ready`, `failed` |
| `voice_sample_consent` | boolean | 필수 | 소희 | 샘플 동의 |
| `ai_processing_consent` | boolean | 필수 | 소희 | AI 처리 동의 |
| `transcript_consent` | boolean | 필수 | 소희 | 기록 동의 |

<a id="interpretation"></a>

### W06 interpretation.status의 data와 R024 interpretation_status

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `state` | string | 필수 | 지호 | `ok`, `failed`, `recovered`. 소희가 영향받은 참여자에게만 안내 |
| `stage` | string 또는 null | 필수 | 지호 | 정상은 `null`. `stt`, `translation`, `tts`, 워커 이탈의 `worker`는 검토 중 |

<a id="clone"></a>

### R024 voice_clone_status가 있을 때

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `voice_sample_id` | string | 필수 | 소희 | 해당 샘플 ID |
| `state` | string | 필수 | 소희 | `collecting`, `ready`, `failed` |
| `attempt` | integer | 필수 | 소희 | 시도 번호 |
| `reason` | string 또는 null | 필수 | 소희 | 사유가 없으면 `null` |

### 장애 알림을 전달할 때

지호의 워커 → 서버 A `POST /internal/ai-events` → 204. 서버 간 `Authorization`을 사용합니다. 소희는 대상 ID를 서버에서만 쓰고 웹에는 [W06](#interpretation) 또는 [복제 상태](#clone)만 보냅니다. 응답을 잃으면 같은 `event_id`로 보냅니다. [기존 내부 규격](../ai-interface.md)의 품질 기록은 이 연결에서 제외합니다.

<a id="batch"></a>

### 상태 전달 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `events` | [event](#event)[] | 필수 | 지호 | 전송할 상태 이벤트 목록 |

<a id="event"></a>

### 상태 이벤트 한 건

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `event_id` | string | 필수 | 지호 | 이벤트마다 발급 |
| `type` | string | 필수 | 지호 | `interpretation.status` 또는 `voice_clone.status` |
| `room_id` | string | 필수 | 영민 | 해당 방 ID |
| `at` | string | 필수 | 지호 | 발생 시각 UTC |
| `data` | object | 필수 | 지호 | 아래의 대상과 상태 필드를 같은 객체에 합침 |

<a id="audience"></a>

### 통역 상태 data · 아래 필드와 W06의 state, stage

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant_ids` | string[] | 필수 | 지호 | 해당 청자만 수신. `worker` 장애는 서버 A에서 감지 |

<a id="owner"></a>

### 복제 상태 data · 아래 필드와 복제 상태 필드

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant_id` | string | 필수 | 영민 | 샘플을 등록한 참여자의 ID. 해당 참여자만 수신 |


<a id="p14"></a>

## 14 개인 명령과 결과

[소켓 예시](../websocket.md)에서 `type`에 따라 `data`를 구분합니다. 방 안에서는 방 소켓, 그 밖에서는 개인 소켓으로 **요청자 한 명**과만 주고받습니다. `command_id`는 상철의 명령 처리기가 발급하고 소희의 웹이 그대로 돌려줍니다.

| 번호와 type | 보냄 → 받음 | data |
|---|---|---|
| W27 `agent.confirm_request` | 상철 → 소희 | [확인 요청](#confirm-request) |
| W28 `agent.confirm` | 소희 → 상철 | [승인 또는 거절](#confirm) |
| W29 `agent.reply` | 상철 → 소희 | [처리 결과](#reply) |
| W30 `client.command` | 상철 → 소희 | [기기 실행 요청](#command) |
| W31 `client.command_result` | 소희 → 상철 | [기기 실행 결과](#result) |
| W05 `glossary.updated` | 상철 → 소희 → 해당 방 | [저장된 용어 변경](#change)만 공개 |

<a id="confirm-request"></a>

### W27 확인 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | W28·W29와 연결 |
| `name` | string | 필수 | 상철 | 용어 변경은 `upsert_room_glossary`. 방 만들기와 친구 초대는 [이벤트 명세](../websocket.md) 참고 |
| `values` | object | 필수 | 상철 | 사용자가 확인할 값. 용어 변경은 [proposal](#proposal) |
| `text` | string | 필수 | 상철 | 확인하는 질문 |

<a id="proposal"></a>

### W27 용어 변경 값

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `source_text` | string | 필수 | 상철 | 원래 표현 |
| `old_meaning` | string 또는 null | 필수 | 상철 | 기존 뜻, 없으면 `null` |
| `new_meaning` | string | 필수 | 상철 | 제안한 뜻 |
| `translations` | object 또는 null | 필수 | 상철 | 언어 코드별 번역문. 만드는 중이면 `null`이고, 다 만들면 같은 `command_id`로 다시 보냄 |

<a id="confirm"></a>

### W28 승인 또는 거절

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | 소희가 받은 명령 ID 그대로 반환 |
| `answer` | string | 필수 | 사용자 | `yes` 또는 `no` |

<a id="reply"></a>

### W29 처리 결과

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | 결과를 연결할 ID |
| `state` | string | 필수 | 상철 | [I02 상태](#answer)와 같은 여섯 값 |
| `name` | string 또는 null | 필수 | 상철 | 명령 이름, 파악하지 못하면 `null` |
| `values` | object 또는 null | 필수 | 상철 | 음량은 [변경 전후](#levels), 용어 저장은 [저장한 뜻](#meaning), 코드 조회는 [조회 결과](#code), 결과가 없으면 `null` |
| `code` | string 또는 null | 필수 | 상철 | 실패 코드 또는 `null` |
| `text` | string 또는 null | 필수 | 상철 | 화면에 보여 줄 질문이나 안내. 없으면 `null` |

<a id="meaning"></a>

### W29 용어 저장 결과

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `source_text` | string | 필수 | 상철 | 승인한 표현 |
| `new_meaning` | string | 필수 | 상철 | 저장한 뜻 |

<a id="command"></a>

### W30 기기 실행 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | W31과 연결 |
| `name` | string | 필수 | 상철 | `set_volume`, `set_muted`, `set_original_audio`, `set_listen_lang`, `create_room` 중 하나 |
| `args` | object | 필수 | 상철 | 이름에 따라 [음량](#volume), [음소거](#mute), [원음](#original) 사용. 듣는 언어와 방 만들기는 [이벤트 명세](../websocket.md) 참고 |

<a id="volume"></a>

### 음량 요청 args

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `target_participant_id` | string | 필수 | 영민 | 대상의 방 참여자 ID |
| `mode` | string | 필수 | 상철 | `scale` 또는 `set` |
| `value` | integer | 필수 | 상철 | `scale`이면 현재 음량에 대한 비율. 50은 절반. `set`이면 바꾼 뒤의 음량 |

`scale`이면 브라우저는 지호의 [`scaleRoomParticipantVolume(target_participant_id, value)`](../../../frontend/src/features/room/roomSession.ts)를 부릅니다. 지금 음량에 비율을 곱해 원음과 통역음에 함께 적용하고 [변경 전후 음량](#levels)을 돌려줍니다. 현재 80에서 `value=50`이면 `{ before: 80, after: 40 }`입니다. 결과는 0~200%로 제한합니다. 대상이 방에 없거나 본인이면 아무것도 바꾸지 않고 `null`을 돌려줍니다. 음소거한 사람은 음량만 바뀌고 음소거는 풀리지 않습니다. 그래서 웹은 음소거 여부를 결과에 함께 담고, 상철은 아직 음소거 중이라고 알립니다.

<a id="mute"></a>

### 음소거 요청 args

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `target_participant_id` | string | 필수 | 영민 | 대상의 방 참여자 ID |
| `muted` | boolean | 필수 | 상철 | 음소거하면 `true`, 해제하면 `false` |

브라우저는 지호의 [`setRoomParticipantMuted(target_participant_id, muted)`](../../../frontend/src/features/room/roomSession.ts)를 부릅니다. 음량은 바꾸지 않으므로 해제하면 원래 음량으로 들립니다. 대상이 방에 없거나 본인이면 아무것도 바꾸지 않고 `NOT_FOUND`로 답합니다. 결과의 `values`는 `null`입니다.

<a id="original"></a>

### 원음 요청 args

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `lang` | string | 필수 | 상철 | 원음 언어. 사람을 말한 명령이면 그 사람의 발화 언어 |
| `on` | boolean | 필수 | 상철 | 원음 청취 여부 |

브라우저는 지호의 [`setOriginalAudio(lang, on)`](../../../frontend/src/features/room/roomCall.ts)를 부릅니다. 그 언어로 말하는 사람의 원음을 통역음과 함께 들려줍니다. 처음 켜면 원음 비율은 30%이고, 이미 정한 비율이 있으면 바꾸지 않습니다. 끄면 비율이 0%가 되어 통역음만 들리고, 다시 켜면 30%부터 시작합니다. 결과의 `values`는 `null`입니다. 통역을 끄고 원음만 듣는 중이면 아무것도 바꾸지 않고 `INVALID_REQUEST`로 답합니다.

<a id="result"></a>

### W31 기기 실행 결과

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | 소희가 받은 ID를 그대로 사용 |
| `ok` | boolean | 필수 | 소희 | 기기 적용 성공 여부 |
| `values` | object 또는 null | 필수 | 소희 | 음량 성공은 [변경 전후](#levels), 별도 결과가 없으면 `null` |
| `code` | string 또는 null | 필수 | 소희 | 성공은 `null`, 실패는 오류 코드. W31 자체가 없으면 상철이 `RESULT_UNKNOWN` 처리 |
| `read_aloud` | boolean | 선택 | 소희 | 끝난 결과를 소리로 들을지. 없으면 `true`. `false`면 상철이 `reply`를 `null`로 응답 |

<a id="levels"></a>

### 음량 실행 결과 values

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `before` | integer | 필수 | 소희 | 변경 전 음량 |
| `after` | integer | 필수 | 소희 | 변경 후 음량 |
| `muted` | boolean | 선택 | 소희 | 그 사람을 음소거해 두었는지. 없으면 `false`. W31에만 있음 |

<a id="p18"></a>

## 18 방 코드 조회와 용어 저장

상철의 `get_invite_code` 요청은 영민이 [방 권한](room.md#permissions)을 확인한 뒤 W29로 답합니다. R032 `POST /rooms/{room_id}/invite-code`는 방장이 별도로 발급할 때만 본문 없이 호출합니다. 200 응답의 `room_code`는 필수 문자열이며 조회와 달리 `null`이 아닙니다.

서버에서는 인증 문맥의 `RoomParticipant`를 [RoomParticipation.currentInviteCode](../../../backend/src/main/java/com/pingpong/api/room/RoomParticipation.java)에 전달합니다. 현재 방장이 아니면 `FORBIDDEN`으로 거절합니다. 현재 방장에게는 발급된 코드 또는 `null`을 반환하며 이 조회로 초대를 바꾸지 않습니다.

<a id="code"></a>

### W29 코드 조회 values

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_code` | string 또는 null | 필수 | 영민 | 현재 여섯 자리 문자열. 미발급은 `null`, 권한 거부는 코드 없이 실패 |

웹 → 상철 R043 `POST /rooms/{room_id}/glossary` → 새 항목 201, 변경 200 [용어](#term). 영민의 방 저장과 용어집 버전을 연결합니다. 409 `TERM_CONFLICT`이면 다시 조회합니다. 저장 후 소희가 [W05](../../../contracts/websocket/glossary.updated.json)를 보냅니다. 저장 성공과 워커 적용은 따로 확인합니다.

<a id="register"></a>

### R043 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `source_text` | string | 필수 | 웹 | 원래 표현 |
| `source_lang` | string | 필수 | 웹 | 원문 언어 |
| `meaning` | string | 선택 | 웹 | 생략하면 기존 뜻 유지, 빈 문자열이면 삭제 |
| `translations` | object | 필수 | 웹 | 언어 코드별 번역문 |
| `old_translations` | object | 선택 | 상철 | 웹이 마지막 조회에서 본 언어별 번역문. 변경 충돌 비교용 |
| `all_games` | boolean | 선택 | 웹 | 모든 게임에서 쓰면 `true`. 생략하면 새 용어는 지금 게임만, 있던 용어는 그대로 |
| `alias_participant_id` | string | 선택 | 웹 | 팀원을 부르는 별명이면 그 사람의 참여자 ID. 이때 `translations`는 빈 객체 |

<a id="term"></a>

### R043 응답 및 W05 term

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `term_id` | string | 필수 | 상철 | 해당 방의 용어 ID |
| `source_text` | string | 필수 | 상철 | 저장한 표현 |
| `source_lang` | string | 필수 | 상철 | 원문 언어 |
| `meaning` | string 또는 null | 필수 | 상철 | 뜻이 없으면 `null` |
| `translations` | object | 필수 | 상철 | 언어 코드별 번역문 |
| `alias_of` | string 또는 null | 필수 | 상철 | 팀원을 부르는 별명이면 그 사람의 닉네임, 아니면 `null` |
| `all_games` | boolean | 필수 | 상철 | 모든 게임에서 쓰는지. `false`면 등록한 게임에서만 |
| `created_by` | string | 필수 | 영민 | 등록한 참여자의 ID |

<a id="change"></a>

### W05 방에 전달하는 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `action` | string | 필수 | 상철 | `upsert`, `delete`, 용어집을 불러온 `reload` |
| `term` | [term](#term) 또는 null | 필수 | 상철 | 변경·삭제한 용어. `reload`면 `null`이고 목록을 다시 조회. 개인 명령과 승인 내용은 제외 |

<a id="p19"></a>

## 19 개인 명령과 발화 경계

지호의 워커 → 상철의 서버 A `POST /internal/voice-commands` → 200 [명령 응답](#answer). 내부 토큰은 `Authorization` 헤더에만 보냅니다. [요청·응답](../ai-interface.md#post-internalvoice-commands-p0)에는 명령으로 판단한 말과, 되물은 뒤에 한 말의 첫 문장만 사용합니다. 서버가 [답이 아니라고 응답한 말](../ai-interface.md#voice-command-not-found)은 평소처럼 통역합니다. 명령과 답은 팀 통역음과 자막에 내보내지 않고, 원음은 [막지 않습니다](../ai-interface.md#voice-command-scope).

<a id="internal"></a>

### I02 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `event_id` | string | 필수 | 지호 | 같은 발화의 재전송이면 같은 ID |
| `command_id` | string 또는 null | 필수 | 상철 | 질문을 들은 뒤 호출어 없이 한 말이면 받은 명령 ID. 호출어로 부른 말은 질문 중이어도 `null` |
| `room_id` | string | 필수 | 영민 | 요청한 방 |
| `participant_id` | string | 필수 | 영민 | 요청한 사람. 다른 참여자의 명령과 합치지 않음 |
| `lang` | string | 필수 | 지호 | 발화 시작 때 고정한 언어 |
| `text` | string | 필수 | 지호 | 명령 전용 인식 결과. 팀 자막과 로그에 남기지 않음 |

<a id="answer"></a>

### I02 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | 같은 명령은 한 번만 실행 |
| `state` | string | 필수 | 상철 | `done`, `clarifying`, `needs_confirm`, `rejected`, `cancelled`, `failed` |
| `code` | string 또는 null | 필수 | 상철 | 실패 코드 또는 `null` |
| `reply` | [spoken](#spoken) 또는 null | 필수 | 상철 | 요청자에게만 읽어 줄 내용. 없으면 `null` |

<a id="spoken"></a>

### 개인 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `text` | string | 필수 | 상철 | 읽어 줄 문장 |
| `lang` | string | 필수 | 상철 | 응답 언어 |

<a id="state"></a>

## 공통 E07 방 상태와 용어집

서버 A만 저장합니다. 지호의 워커가 `room:{room_id}:state`에서 읽은 `glossary_version`을 `room:{room_id}:glossary:v{N}`의 `N`으로 사용합니다. 상철의 인식과 번역은 한 발화에 같은 용어를 사용합니다. 방 `version`이 건너뛰면 다시 조회합니다. [상태 예시](../../../contracts/redis/state.json) · [용어 예시](../../../contracts/redis/glossary.json)

<a id="snapshot"></a>

### 방 상태

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `room_id` | string | 필수 | 영민 | 상태를 읽은 방 |
| `version` | integer | 필수 | 영민 | 방 상태 변경 번호. 개인의 `session_version`과 구분 |
| `game` | string | 필수 | 영민 | 게임 키 |
| `map` | string 또는 null | 필수 | 영민 | 미선택이면 `null` |
| `glossary_version` | integer | 필수 | 서버 A | 현재 방에서 참조하는 용어집 번호 |
| `participants` | [speaker](#speaker)[] | 필수 | 영민 | 퇴장하지 않은 참여자 목록 |

<a id="speaker"></a>

### 워커가 읽는 참여자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant_id` | string | 필수 | 영민 | 방 안의 사람 ID |
| `number` | integer | 필수 | 영민 | 참여자 번호 |
| `nickname` | string | 필수 | 영민 | 표시 이름 |
| `speak_lang` | string | 필수 | 지호 | 현재 발화 언어 |
| `listen_lang` | string | 필수 | 지호 | 현재 수신 언어 |
| `interpretation_on` | boolean | 필수 | 지호 | 통역 설정 |
| `voice_clone_on` | boolean | 필수 | 소희 | 복제 사용 여부 |
| `voice_sample_id` | string 또는 null | 필수 | 소희 | 연결된 샘플이 없으면 `null` |
| `default_voice_id` | string | 필수 | 서버 A | 참여자 번호로 배정한 기본음 ID |
| `transcript_consent` | boolean | 필수 | 소희 | 기록 동의 여부 |

<a id="glossary"></a>

### 용어집

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `glossary_version` | integer | 필수 | 서버 A | 방이 참조한 버전과 일치해야 함 |
| `terms` | [word](#word)[] | 필수 | 상철 | 이 버전의 용어 목록 |

<a id="word"></a>

### 인식과 번역이 공유하는 용어

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `term_id` | string | 필수 | 상철 | 용어 ID |
| `layer` | string | 필수 | 상철 | `COMMON`, `GENRE`, `MECHANIC`, `GAME`, `MAP`, `ROOM` |
| `source_text` | string | 필수 | 상철 | 원래 표현 |
| `source_lang` | string | 필수 | 상철 | 원문 언어 |
| `translations` | object | 필수 | 상철 | 언어 코드별 번역문 |

## 워커 알림과 웹 알림의 구분

서버 A → 워커 C는 Redis `room:{room_id}`에 [변경 알림](../ai-interface.md)을 보냅니다. 이름이 같은 `glossary.updated`도 **소켓 W05**에는 `action`과 `term`, **Redis**에는 버전 번호를 보냅니다. 아래 표는 해당 연결에서 소비할 값입니다.

<a id="notice"></a>

### Redis 알림

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `type` | string | 필수 | 서버 A | 해당 변경의 이벤트 이름 |
| `version` | integer | 필수 | 서버 A | 변경 시점의 방 상태 번호 |
| `data` | object | 필수 | 서버 A | 아래에서 type에 맞는 객체를 사용 |

`participant.joined`·`participant.left`의 `data`는 [워커용 참여자](#speaker) 한 명입니다. 웹 W01의 `participant`와 `count`가 들어 있는 객체를 보내지 않습니다.

<a id="changed"></a>

### settings.updated의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `participant_id` | string | 필수 | 영민 | 설정이 바뀐 사람 |
| `speak_lang` | string | 선택 | 지호 | 발화 언어가 바뀌었을 때 전송 |
| `listen_lang` | string | 선택 | 지호 | 수신 언어가 바뀌었을 때 전송 |
| `interpretation_on` | boolean | 선택 | 지호 | 통역 여부가 바뀌었을 때 전송 |
| `voice_clone_on` | boolean | 선택 | 소희 | 복제 여부가 바뀌었을 때 전송 |

<a id="glossary-version"></a>

### glossary.updated의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `glossary_version` | integer | 필수 | 서버 A | 새로 읽을 용어집 번호 |

<a id="removed"></a>

### voice_sample.deleted의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `voice_sample_id` | string | 필수 | 소희 | 삭제한 샘플 ID. 해당 캐시를 폐기 |

<a id="pending"></a>

### agent.pending_ended의 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `command_id` | string | 필수 | 상철 | 확인 대기가 끝난 명령 |
| `participant_id` | string | 필수 | 영민 | 요청자만 해당 대기를 해제 |
| `reply` | [spoken](#spoken) 또는 null | 필수 | 상철 | 읽을 응답이 없으면 `null` |
