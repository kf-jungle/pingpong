# WebSocket 이벤트 명세서

> 팀 노션 문서(2026-12-24 17:27 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

| 항목 | 내용 |
|---|---|
| 버전 | v0.10 (Draft) |
| 최종 수정 | 2026-12-31 |
| 구간 | 브라우저 ↔ Spring Boot |
| 상태 | 팀 검토 전. `data` 필드는 모두 제안 |

공통 규칙과 에러 코드는 **메인 API 명세서** 참고.

**필드 표 읽는 법**　타입, 필수 여부, 설명은 2026-12-24에 추가한 제안이며 팀 검토 전이다.

- `O`는 키를 항상 보내고 `X`는 생략할 수 있다. `null`은 타입에 명시한 필드만 허용한다. [연결별 필드 기준](../agreements/fields.md)에서 양쪽 담당자와 값의 범위를 확인한다.
- 구분: "명세"는 이 문서에 이름이 있던 필드, "명세(검토 중)"는 본문에 "제안"이나 "검토 중"으로 적혀 있던 필드, "제안"은 이번에 이름을 붙인 필드다. 첫 표에 적힌 대로 `data` 필드는 "명세"로 표시한 것도 확정 전이다.
- 타입에 적힌 `Room`, `Term`, `Message`는 [P0 요청·응답 초안](p0/README.md)의 "3. 공통 객체"에 있다.
- P1·P2 이벤트의 표는 구현할 때 추가한다.

## 1. 연결

| 연결 | 대상 | 연결 시점 | 용도 |
|---|---|---|---|
| `/ws/me` | 로그인 사용자 | 로그인한 동안 | 채팅, 친구, 통화 수신, 서버 상태 |
| `/ws/rooms/{room_id}` | 방 참여자 (게스트 포함) | 방에 있는 동안 | 참여자, 통역 상태, 용어, 에이전트 |

**메시지 형식**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `type` | string | O | 이벤트 이름 | 명세 |
| `data` | object | O | 이벤트별 필드. 2~5장의 표 참고 | 명세 |

```json
{
  "type": "participant.left",
  "data": {
    "participant_id": "p_2",
    "count": 1,
    "reason": "left"
  }
}
```

- 변경 요청은 REST로 보낸다. 브라우저 발신 이벤트는 `client.command_result`와 `agent.confirm`이다. 재생 시각은 이 연결로 보내지 않는다(§5).
- 연결이 끊긴 동안 이벤트를 재전송하지 않는다. 재연결 후 `GET /rooms/{room_id}`로 상태를 복원한다. REST §13의 `interpretation_status`와 `voice_clone_status`는 사용자 설정과 분리한 응답 제안이다.
- 음성과 자막은 WebSocket이 아니라 LiveKit으로 전송 (**AI 인터페이스 명세서** 참고)
- 방향 표기: S→C는 서버에서 브라우저로, C→S는 브라우저에서 서버로

## 2. 방 이벤트 `/ws/rooms/{room_id}`

| 우선순위 | 방향 | 이벤트 | 언제 | `data` | 받는 사람 |
|---|---|---|---|---|---|
| P0 | S→C | `participant.joined` | 참여자 입장 | `participant`, `count` | 방 전체 |
| P0 | S→C | `participant.left` | 참여자 퇴장, 내보내기 | `participant_id`, `count`, `reason` | 방 전체 (내보낸 사람 포함) |
| P0 | S→C | `participant.updated` | 참여자 정보 변경 | `participant`, `count` | 방 전체 |
| P0 | S→C | `room.updated` | 방장 승계, 공개 범위·게임·맵 변경. P1에서 권한 범위 변경 추가 | `room` | 방 전체 |
| P0 | S→C | `glossary.updated` | 방 용어 등록·교정·삭제, 용어집 불러오기 | `action`, `term` | 방 전체 |
| P0 | S→C | `interpretation.status` | 통역 장애·복구 | `state`, `stage` | 영향받는 사람 |
| P0 | S→C | `voice_clone.status` | 목소리 복제 상태 변경 | `voice_sample_id`, `state`, `attempt`, `reason` | 본인 |
| P1 | S→C | `utterance.reported` | 청자가 내 발화의 통역 확인을 요청 | `utterance_id`, `lang`, `source_lang`, `source_text`, `back_translation`, `expires_at`, `terms` | 화자 |
| P2 | S→C | `moderation.warned` | 발언 경고 | 구현 시 확정 | 구현 시 확정 |
| P2 | S→C | `glossary.candidate` | 반복해서 나온 미등록 은어 제안 | 구현 시 확정 | 구현 시 확정 |
| P2 | S→C | `transcript.updated` | 대화 기록 시작·중지 | 구현 시 확정 | 방 전체 |

**참여자 입장**. 참여자 정보 변경(`participant.updated`)도 같은 형식.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `participant` | object | O | 참여자 | 명세 |
| `participant.participant_id` | string | O | 참여자 ID | 명세 |
| `participant.number` | integer | O | 방 안에서 쓰는 참여자 번호 | 명세 |
| `participant.nickname` | string | O | 닉네임 | 명세 |
| `participant.speak_lang` | string | O | 발화 언어. `ko`, `en`, `ja`, `zh` | 명세 |
| `count` | integer | O | 현재 인원수 | 명세 |

```json
{
  "type": "participant.joined",
  "data": {
    "participant": {
      "participant_id": "p_2",
      "number": 2,
      "nickname": "Alex",
      "speak_lang": "en"
    },
    "count": 2
  }
}
```

**참여자 퇴장**. `reason`은 `left`(스스로 나감, 연결 끊김) 또는 `removed`(방장이 내보냄). 내보낸 사람에게는 이 이벤트를 보낸 뒤 연결을 끊음.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `participant_id` | string | O | 나간 참여자 ID | 명세 |
| `count` | integer | O | 퇴장 후 인원수 | 명세 |
| `reason` | string | O | `left`(스스로 나감, 연결 끊김), `removed`(방장이 내보냄) | 명세 |

**방 정보 변경**. `room`은 `GET /rooms/{room_id}` 응답의 `room`과 같은 형식. 초대 코드는 넣지 않음. 임시방 방장이 나가면 `participant.left`에 이어 [방장 변경 예시](../../contracts/websocket/room.updated.json)처럼 알린다. 새 방장은 방을 다시 조회해 초대 정보를 받는다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `room` | `Room` | O | 변경 후의 방 정보 | 명세 |

**용어 변경**. `action`은 `upsert`(등록·교정), `delete`(기본 용어로 복귀), `reload`(용어집을 불러와 여러 용어가 바뀜) 중 하나. 다음 발화부터 적용. 게임을 바꿔 숨거나 다시 보이는 용어는 이 이벤트 없이 `room.updated`로만 알린다. 화면은 `game`이 달라졌으면 `GET /rooms/{room_id}/glossary`를 다시 부른다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `action` | string | O | `upsert`(등록·교정), `delete`(기본 용어로 복귀), `reload`(목록을 다시 읽어야 함) | 명세 |
| `term` | `Term` 또는 null | O | 대상 용어. 필드는 아래 예시와 같음. [`reload`](../../contracts/websocket/glossary.updated.reload.json)면 `null` | 명세 |

```json
{
  "type": "glossary.updated",
  "data": {
    "action": "upsert",
    "term": {
      "term_id": "t_1",
      "source_text": "개피",
      "source_lang": "ko",
      "meaning": "체력이 거의 없음",
      "translations": {
        "en": "one shot",
        "zh": "残血"
      },
      "alias_of": null,
      "all_games": false,
      "created_by": "p_1"
    }
  }
}
```

**통역 상태**　`state`는 ok / failed / recovered, `stage`는 stt / translation / tts다. failed이면 해당 청자에게 원음을 자동으로 들려주고 상태를 알린다. recovered이면 사용자의 기존 청취 설정을 복원한다. 개인 명령은 장애 중에도 통역음과 자막에 내보내지 않는다.

**설계 제안**　워커 미입장·이탈은 `stage=worker`로 구분한다. 서버 A가 최초 입장 제한 시간 초과 또는 이탈을 감지해 통지한다. 재배정 후 통역 준비를 확인하고 복구를 알린다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `state` | string | O | `ok`, `failed`, `recovered` | 명세 |
| `stage` | string 또는 null | O | 문제가 생긴 단계. `stt`, `translation`, `tts`. `worker`(워커 미입장·이탈)는 검토 중. 정상이면 `null` | 명세 |

```json
{
  "type": "interpretation.status",
  "data": {
    "state": "failed",
    "stage": "tts"
  }
}
```

**목소리 복제 상태**. `state`는 `collecting`, `ready`, `failed`. `attempt`는 1~5.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `voice_sample_id` | string | O | 목소리 샘플 ID | 명세 |
| `state` | string | O | `collecting`, `ready`, `failed` | 명세 |
| `attempt` | integer | O | 시도 횟수. 1~5 | 명세 |
| `reason` | string 또는 null | O | 마지막 시도의 실패 사유. 없으면 `null`. `TOO_NOISY` 외의 값은 미정 | 명세 |

```json
{
  "type": "voice_clone.status",
  "data": {
    "voice_sample_id": "vs_123",
    "state": "collecting",
    "attempt": 2,
    "reason": "TOO_NOISY"
  }
}
```

**'통역 확인 요청' (P1)**. `lang`은 요청한 사람이 들은 언어, `source_lang`은 내가 말한 언어. 화자에게는 모국어만 보여 주고, `terms`의 뜻 후보에서 고르거나 직접 입력하게 함. `terms`는 최대 3개, 표현마다 뜻도 최대 3개. 용어집에 넣을 게임 은어만 담으므로, 보통 말뿐이면 비어 있음. 누가 요청했는지는 알리지 않음. 통역이 끝나고 30분 뒤인 `expires_at`이 지나면 화면에서 지움. 접속이 끊긴 동안의 요청은 다시 보내지 않으므로, 청자가 다시 요청해야 함.

```
{
  "type": "utterance.reported",
  "data": {
    "utterance_id": "u_9", "lang": "zh", "source_lang": "ko", "source_text": "쟤 개피야", "back_translation": "쟤는 개의 피야",
    "expires_at": "2026-12-24T03:30:00.950Z",
    "terms": [ { "source_text": "개피", "meanings": ["체력이 거의 없음", "개의 피"] } ]
  }
}
```

## 3. 개인 이벤트 `/ws/me`

서버는 기본 15초마다 빈 WebSocket Ping을 보낸다. 세션 수명은 연장하지 않는다. 같은 로그인의 일일 세션 ID 변경은 기존 연결에 반영하고, 로그아웃·다른 기기에서의 비밀번호 변경 등으로 세션이 무효가 되면 다음 본문을 보내기 전에 연결을 닫는다.

[1:1 DM 일반 글](../../contracts/websocket/direct-message.created.json)과 초대에는 `data.channel_type`이 `direct`로 표시된다. 발신자와 상대의 읽기 가능한 기기에 W12를 보내며, 서버 채널의 알림 대상 목록에 없는 글을 임의로 DM으로 분류하지 않는다. [그룹 DM 글](../../contracts/websocket/group-message.created.json)은 `group`이며 발송 직전의 참여자에게 보낸다. 그룹에서는 멘션 이벤트를 보내지 않는다. 기존 초대는 `ROOM_INVITE`로도 구분한다.

1:1 DM 파티 초대는 [초대 메시지 예시](../../contracts/websocket/room-invite.created.json)와 같이 `message.created` 한 건으로 전달한다. 별도 친구 초대 이벤트와 멘션 이벤트는 발송하지 않는다. 방 이름을 멘션으로 해석하지 않는다. 권한 확인 및 코드 교환은 [초대 연동](general/chat.md#room-invite)을 따른다.

누가 서버에 들어오면 고른 채널의 [환영 글](../../contracts/websocket/member-joined.created.json)도 `message.created`로 보낸다. 멘션 이벤트는 보내지 않는다. [`MEMBER_JOINED` 기준](general/chat.md#member-joined)을 따른다.

[메시지 예시](../../contracts/websocket/message.created.json) · [개인 멘션 예시](../../contracts/websocket/mention.created.json) · [수정 예시](../../contracts/websocket/message.updated.json) · [삭제 예시](../../contracts/websocket/message.deleted.json)

PP-114는 로그인 세션 쿠키로 연결하며 서버가 발송 직전에 세션과 채널 READ 권한을 재확인한다. PP-41 메시지 저장이 커밋되면 [PersonalSocket.deliver](../../backend/src/main/java/com/pingpong/api/notification/PersonalSocket.java)에 수신자 ID, 저장한 메시지, 작성자 태그를 전달한다. 현재 단일 API 프로세스에 연결된 클라이언트만 지원한다. 클라이언트는 먼저 온 이벤트로 알림을 결정하고 계정·채널·메시지 ID로 중복을 제거한다. PP-41의 새 메시지 커밋에서만 발송한다. 재전송된 동일 요청은 새 이벤트를 만들지 않는다. W12의 data.message.channel_seq가 끊기면 [R079](general/chat.md#query)로 누락을 복원한다. W17의 text에는 W12와 같은 저장 본문을 실어 첫 이벤트만으로 발신자와 내용을 미리 보여 준다. 이전 서버가 text를 보내지 않으면 발신자와 위치만으로 알린다. W17만으로는 채팅 복구 위치를 변경하지 않는다.

모두 P0, S→C.

| 분류 | 이벤트 | 언제 | `data` | 받는 사람 |
|---|---|---|---|---|
| 채팅 | `message.created` | 새 메시지 | `message` | 채널을 볼 수 있는 사람 |
| 채팅 | `message.updated` | 메시지 수정, 링크 미리보기 추가(P1) | `message` | 채널을 볼 수 있는 사람 |
| 채팅 | `message.deleted` | 메시지 삭제 | `channel_id`, `message_id` | 채널을 볼 수 있는 사람 |
| 채팅 | `reaction.updated` | 이모지 반응 추가·취소 | `channel_id`, `message_id`, `emoji`, `count`, `counts`, `version`, `mine`(본인) | 채널을 볼 수 있는 사람 |
| 채팅 | `pin.updated` | 메시지 고정·해제 | `channel_id`, `message_id`, `pinned`, `notice` | 채널을 볼 수 있는 사람 |
| 채팅 | `mention.created` | 나를 멘션 | `channel_id`, `message_id`, `from_user`, `text` | 멘션된 사람 |
| DM | `dm.updated` | 그룹 이름·참여자 변경 | `channel_id` | 그룹 참여자와 방금 나간 사람 |
| 친구 | `friend.requested` | 친구 요청 도착 | `request_id`, `from_user` | 요청받은 사람 |
| 친구 | `friend.updated` | 친구 수락·삭제 | `user`, `state` | 두 사람 |
| 통화 | `call.incoming` | 전화 수신 | `room_id`, `from_user` | 받는 사람 |
| 통화 | `call.accepted` | 상대가 수락 | `room_id` | 거는 사람 |
| 통화 | `call.ended` | 통화 종료 | `room_id`, `reason` | 두 사람 |
| 서버 | `server.updated` | 채널·카테고리·멤버 변경 | `server_id` | 서버 멤버 |
| 서버 | `voice.updated` | 음성 채널 인원·언어 변경 | `channel_id`, `participants`, `langs` | 서버 멤버 |
| 상태 | `presence.updated` | 보이는 활동 상태 변경 | `user_id`, `status` | 접속 중인 친구, 같은 서버 멤버, 본인의 모든 기기. 차단한 사이는 제외 |

- `message`는 REST의 메시지 응답과 같은 형식
- `server.updated`를 받으면 `GET /servers/{server_id}`로 다시 조회
- `dm.updated`는 바뀐 내용을 싣지 않는다. 받으면 `GET /dms/{channel_id}`와 목록을 다시 조회한다. 나간 사람은 403을 받는다. [예시](../../contracts/websocket/dm.updated.json)
- `friend.updated`의 `state`는 `added`, `removed`
- `presence.updated`는 보이는 값이 바뀔 때만 보낸다. 마지막 `/ws/me` 연결이 끊기고 30초 안에 다시 연결되지 않으면 `offline`을 보낸다. 연결이 없던 동안의 변경은 다시 보내지 않으므로 연결할 때마다 목록을 다시 조회한다. 이미 조회하는 중이면 취소하고 새로 조회한다
- 서버는 15초마다 핑을 보내고 세 번 연속 응답이 없는 `/ws/me` 연결을 닫는다. 브라우저는 핑에 자동으로 응답한다
- `call.ended`의 `reason`은 `declined`(거절), `no_answer`(무응답), `hung_up`(끊음)

**이벤트별 `data` 필드**

| 이벤트 | 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|---|
| `message.created` | `message` | `Message` | O | 새 메시지 | 명세 |
| `message.created` | `channel_type` | string | 조건 | 1:1 DM이면 `direct`, 그룹 DM이면 `group`, 서버 채널이면 생략 | 명세 |
| `message.updated` | `message` | `Message` | O | 수정된 메시지 | 명세 |
| `message.deleted` | `channel_id` | string | O | 채널 또는 DM ID | 명세 |
| `message.deleted` | `message_id` | string | O | 메시지 ID | 명세 |
| `reaction.updated` | `channel_id` | string | O | 채널 또는 DM ID | 명세 |
| `reaction.updated` | `message_id` | string | O | 메시지 ID | 명세 |
| `reaction.updated` | `emoji` | string | O | 추가하거나 취소한 이모지 | 명세 |
| `reaction.updated` | `count` | integer | O | 이 이모지로 반응한 사람 수. 모두 취소하면 0 | 명세 |
| `reaction.updated` | `counts` | array | O | 활성 종류의 emoji와 count, 최초 등록순 | 명세 |
| `reaction.updated` | `version` | integer | O | 글별 반응 변경 순번 | 명세 |
| `reaction.updated` | `mine` | boolean | 조건 | 변경한 사람의 모든 세션에만 현재 선택 여부 전송 | [예시](../../contracts/websocket/reaction.updated.json) |
| `pin.updated` | `notice` | Message | O | 고정 이력 한 건. 해제는 같은 ID로 갱신한다. | [예시](../../contracts/websocket/pin.updated.json) |
| `pin.updated` | `channel_id` | string | O | 채널 또는 DM ID | 명세 |
| `pin.updated` | `message_id` | string | O | 메시지 ID | 명세 |
| `pin.updated` | `pinned` | boolean | O | 고정 여부 | 명세 |
| `mention.created` | `channel_id` | string | O | 채널 또는 DM ID | 명세 |
| `mention.created` | `message_id` | string | O | 메시지 ID | 명세 |
| `mention.created` | `from_user` | object | O | 멘션한 사용자 | 명세 |
| `mention.created` | `text` | string | X | 채널 READ 권한을 확인한 뒤 전달하는 메시지 본문. 구버전 생략 가능 | 제안 |
| `dm.updated` | `channel_id` | string | O | 이름이나 참여자가 바뀐 그룹 DM ID | 제안 |
| `friend.requested` | `request_id` | string | O | 친구 요청 ID | 명세 |
| `friend.requested` | `from_user` | object | O | 요청을 보낸 사용자 | 명세 |
| `friend.updated` | `user` | object | O | 상대 사용자 | 명세 |
| `friend.updated` | `state` | string | O | `added`, `removed` | 명세 |
| `call.incoming` | `room_id` | string | O | 통화방 ID | 명세 |
| `call.incoming` | `from_user` | object | O | 전화를 건 사용자 | 명세 |
| `call.accepted` | `room_id` | string | O | 통화방 ID | 명세 |
| `call.ended` | `room_id` | string | O | 통화방 ID | 명세 |
| `call.ended` | `reason` | string | O | `declined`(거절), `no_answer`(무응답), `hung_up`(끊음) | 명세 |
| `server.updated` | `server_id` | string | O | 서버 ID | 명세 |
| `voice.updated` | `channel_id` | string | O | 음성 채널 ID | 명세 |
| `voice.updated` | `participants` | integer | O | 현재 인원수 | 명세 |
| `voice.updated` | `langs` | string 배열 | O | 참여자들의 언어 | 명세 |
| `presence.updated` | `user_id` | string | O | 사용자 ID | 명세 |
| `presence.updated` | `status` | string | O | 지금 보이는 활동 상태. `online`(온라인), `away`(자리 비움), `in_game`(게임 중), `offline`(오프라인). 모르는 값은 표시하지 않음. [예시](../../contracts/websocket/presence.updated.json) | 현재 구현 |

`from_user`와 `user`의 필드

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `user_id` | string | O | 사용자 ID | 명세 |
| `nickname` | string | O | 닉네임 | 명세 |
| `tag` | string | O | 식별번호 4자리. 앞자리 0을 유지하는 문자열 | 명세 |

**전화 수신**

```json
{
  "type": "call.incoming",
  "data": {
    "room_id": "r_7",
    "from_user": {
      "user_id": "u_1",
      "nickname": "민수",
      "tag": "0427"
    }
  }
}
```

**음성 채널 인원 변경**

```json
{
  "type": "voice.updated",
  "data": {
    "channel_id": "c_2",
    "participants": 2,
    "langs": ["ko", "en"]
  }
}
```

## 4. 에이전트 이벤트

**P0 · 1/6**　팀원별 음량 조절, 원음 청취 전환, 방 코드 조회, 방 전용 용어 교정에 필요한 확인·응답·제어 이벤트를 먼저 적용했다. 방 만들기, 듣는 언어, 친구 초대도 같은 이벤트를 쓴다. 명령과 응답은 요청자에게만 전달한다. 호출부터 확인·종료까지 팀 통역음과 자막에 내보내지 않는다. 명령하는 원음은 [막지 않는다](ai-interface.md#voice-command-scope). 다른 명령의 구현 시기는 별도로 관리한다.

방 안에서 요청하면 `/ws/rooms/{room_id}` 사용. 요청한 사람에게만 전송. 방 밖에서는 [입력창 요청](ai-interface.md#typed-command)의 응답으로만 알린다.

| 방향 | 이벤트 | 용도 | `data` |
|---|---|---|---|
| S→C | `agent.confirm_request` | 실행해도 되는지 확인 요청 | `command_id`, `name`, `values`, `text` |
| C→S | `agent.confirm` | 확인 응답 (`yes` / `no`) | `command_id`, `answer` |
| S→C | `agent.reply` | 처리 결과, 되묻기 | `command_id`, `state`, `name`, `values`, `code`, `text` |
| S→C | `client.command` | 브라우저가 실행할 명령 | `command_id`, `name`, `args` |
| C→S | `client.command_result` | 실행 결과 | `command_id`, `ok`, `values`, `code` |

**이벤트별 `data` 필드**

| 이벤트 | 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|---|
| `agent.confirm_request` | `command_id` | string | O | 명령 ID | 명세 |
| `agent.confirm_request` | `name` | string | O | 명령 이름 | 명세 |
| `agent.confirm_request` | `values` | object | O | 확인 화면에 표시할 값. 명령마다 다름 | 명세 |
| `agent.confirm_request` | `text` | string | O | 확인하는 질문. 음성으로 들려주는 말과 같음 | 현재 구현 |
| `agent.confirm` | `command_id` | string | O | 명령 ID | 명세 |
| `agent.confirm` | `answer` | string | O | `yes`, `no` | 명세 |
| `agent.reply` | `command_id` | string | O | 명령 ID | 명세 |
| `agent.reply` | `state` | string | O | 처리 상태. `done`, `clarifying`, `needs_confirm`, `rejected`, `cancelled`, `failed` | 명세 |
| `agent.reply` | `name` | string 또는 null | O | 명령 이름. 명령을 파악하지 못했으면 `null` | 명세 |
| `agent.reply` | `values` | object 또는 null | O | 결과 값. 명령마다 다름 | 명세 |
| `agent.reply` | `code` | string 또는 null | O | 실패했을 때의 에러 코드 | 명세 |
| `agent.reply` | `text` | string 또는 null | O | 되묻는 질문 등 화면에 표시할 문장 | 명세 |
| `client.command` | `command_id` | string | O | 명령 ID | 명세 |
| `client.command` | `name` | string | O | 명령 이름 | 명세 |
| `client.command` | `args` | object | O | 실행에 필요한 인자. 명령마다 다름 | 명세 |
| `client.command_result` | `command_id` | string | O | 명령 ID | 명세 |
| `client.command_result` | `ok` | boolean | O | 실행 성공 여부 | 명세 |
| `client.command_result` | `values` | object 또는 null | O | 실행 결과 값. 명령마다 다름 | 명세 |
| `client.command_result` | `code` | string 또는 null | O | 실패했을 때의 에러 코드 | 명세 |
| `client.command_result` | `read_aloud` | boolean | X | 끝난 결과를 소리로 들을지. 기기마다 정하며, 보내지 않으면 `true`. 질문과 실패는 이 값과 관계없이 들려줌 | 현재 구현 |

명령마다 다른 `values`와 `args`의 필드는 아래 명령별 표에 있다.

**확인이 필요한 명령**: "이 방에서 눕혔다는 기절로 번역해 줘"

`agent.confirm_request`의 `values`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `values.source_text` | string | O | 원래 표현 | 명세 |
| `values.old_meaning` | string 또는 null | O | 지금 적용 중인 뜻. 없으면 `null` | 명세 |
| `values.new_meaning` | string | O | 새 뜻 | 명세 |
| `values.translations` | object(언어 코드별 string) 또는 null | O | 언어별 번역 표현. 만드는 중이면 `null` | 명세 |

`agent.reply`의 `values`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `values.source_text` | string | O | 원래 표현 | 명세 |
| `values.new_meaning` | string | O | 저장된 뜻 | 명세 |

- 뜻을 먼저 묻고 번역은 묻는 동안 만든다. 번역이 준비되면 같은 `command_id`로 `agent.confirm_request`를 한 번 더 보내며, 화면은 앞의 내용을 바꿔 보여 준다. 이미 끝난 질문의 번역이면 버린다.
- 말로 “응”이라고 하거나 화면에서 답할 수 있다. 먼저 온 답만 쓴다. 끝나면 같은 `command_id`의 `agent.reply`가 오므로 확인 창을 닫는다.
- 10초 안에 답이 없거나 번역을 만들지 못하면 저장하지 않는다. 시간이 지났으면 `cancelled`, `CONFIRM_EXPIRED`이고 `text`는 `null`이다.
- 예시: [확인 요청](../../contracts/websocket/agent.confirm_request.json), [답](../../contracts/websocket/agent.confirm.json), [결과](../../contracts/websocket/agent.reply.term.json)

```json
[
  {
    "type": "agent.confirm_request",
    "data": {
      "command_id": "cmd_1",
      "name": "upsert_room_glossary",
      "values": {
        "source_text": "눕혔다",
        "old_meaning": "처치했다",
        "new_meaning": "기절시켰다",
        "translations": {
          "en": "knocked"
        }
      },
      "text": "눕혔다를 기절시켰다로 통역할까요?"
    }
  },
  {
    "type": "agent.confirm",
    "data": {
      "command_id": "cmd_1",
      "answer": "yes"
    }
  },
  {
    "type": "agent.reply",
    "data": {
      "command_id": "cmd_1",
      "state": "done",
      "name": "upsert_room_glossary",
      "values": {
        "source_text": "눕혔다",
        "new_meaning": "기절시켰다"
      },
      "code": null,
      "text": null
    }
  }
]
```

**브라우저가 실행하는 명령**: "2번 소리 반으로 줄여 줘"

`client.command`의 `args`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `args.target_participant_id` | string | O | 음량을 바꿀 참여자 ID | 명세 |
| `args.mode` | string | O | `scale`(지금 음량에 대한 비율), `set`(정한 음량으로 맞춤) | 현재 구현 |
| `args.value` | integer | O | `scale`이면 비율(%). 50이면 절반. `set`이면 바꾼 뒤의 음량(%) | 현재 구현 |

`client.command_result`와 `agent.reply`의 `values`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `values.before` | integer | O | 변경 전 음량 | 명세 |
| `values.after` | integer | O | 변경 후 음량 | 명세 |
| `values.muted` | boolean | X | 그 사람을 음소거해 두었는지. 음량을 바꿔도 음소거는 풀리지 않는다. 없으면 `false`. `client.command_result`에만 있다 | 현재 구현 |

```json
[
  {
    "type": "client.command",
    "data": {
      "command_id": "cmd_2",
      "name": "set_volume",
      "args": {
        "target_participant_id": "p_2",
        "mode": "scale",
        "value": 50
      }
    }
  },
  {
    "type": "client.command_result",
    "data": {
      "command_id": "cmd_2",
      "ok": true,
      "values": {
        "before": 80,
        "after": 40,
        "muted": false
      },
      "code": null,
      "read_aloud": true
    }
  }
]
```

**팀원 한 명 음소거**: "3번 잠깐 뮤트해 줘"

`client.command`의 `args`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `args.target_participant_id` | string | O | 소리를 끄거나 켤 참여자 ID | 현재 구현 |
| `args.muted` | boolean | O | 음소거하면 `true`, 해제하면 `false` | 현재 구현 |

정해 둔 음량은 바꾸지 않는다. `client.command_result`와 `agent.reply`의 `values`는 `null`이다.

```json
{
  "type": "client.command",
  "data": {
    "command_id": "cmd_3",
    "name": "set_muted",
    "args": {
      "target_participant_id": "p_2",
      "muted": true
    }
  }
}
```

**원음 청취 전환**: "알렉스 원음도 같이 들려줘"

`client.command`의 `args`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `args.lang` | string | O | 원음을 들을 언어 | 명세 |
| `args.on` | boolean | O | 원음 청취 여부 | 명세 |

사람을 말한 명령도 서버가 그 사람의 언어로 바꿔 보낸다. `client.command_result`와 `agent.reply`의 `values`는 `null`이다.

```json
{
  "type": "client.command",
  "data": {
    "command_id": "cmd_4",
    "name": "set_original_audio",
    "args": {
      "lang": "en",
      "on": true
    }
  }
}
```

**방 코드 조회**: "우리 방 코드 알려줘"

`agent.reply`의 `values`

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `values.room_code` | string 또는 null | O | 6자리 코드. 앞자리 0을 유지하는 문자열. 발급 전이면 `null` | 명세 |

[예시](../../contracts/websocket/agent.reply.room_code.json). 방장이 아니면 `rejected`, `FORBIDDEN`이고 코드는 보내지 않는다.

**듣는 언어**: "영어로 들을래"

`client.command`의 `args.listen_lang`(string)에 바꿀 언어를 보낸다. 브라우저는 통역 설정 버튼과 같은 `PATCH /rooms/{room_id}/settings/interpretation`으로 저장하고 결과를 보낸다. 언어를 말하지 않았으면 `clarifying`으로 되묻는다. [예시](../../contracts/websocket/client.command.set_listen_lang.json)

`client.command_result`와 `agent.reply`의 `values`는 `null`이다.

**방 만들기**: "배그 듀오 방 만들어 줘"

`agent.confirm_request`의 `values`와 `client.command`의 `args`가 같다.

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `name` | string | O | 방 이름 | 현재 구현 |
| `game` | string | O | 게임 키. 말하지 않았으면 먼저 되묻는다 | 현재 구현 |
| `map` | string 또는 null | O | 맵 키 | 현재 구현 |
| `capacity` | integer 또는 null | O | 정원 | 현재 구현 |
| `visibility` | string 또는 null | O | `public`, `private` | 현재 구현 |

- 말하지 않은 값은 `null`이고 화면이 방 만들기와 같은 기본값을 채워 확인 창에 보여 준다.
- 승인하면 `client.command`가 온다. 브라우저는 받았다고 먼저 알리고, 지금 방에서 나간 뒤 `POST /rooms`로 만든다. `request_id`는 `command_id`에서 만들어 여러 탭이 함께 실행해도 방은 하나다.
- 방을 만들지 못하면 채운 값을 방 만들기 화면에 그대로 옮긴다.
- 예시: [확인 요청](../../contracts/websocket/agent.confirm_request.create_room.json), [실행](../../contracts/websocket/client.command.create_room.json)

**친구 초대**: "미나 초대해 줘"

서버가 실행하므로 `client.command`가 없다. `agent.confirm_request`와 `agent.reply`의 `values`는 친구의 `nickname`(string)과 `tag`(string)다. [예시](../../contracts/websocket/agent.confirm_request.invite_friend.json). 지금은 [꺼 둔 명령](ai-interface.md#shared-command)이다.

**참여자 내보내기**: "민재 내보내 줘"

서버가 실행하므로 `client.command`가 없다. 방장에게만 묻는다. 내보낸 뒤의 `agent.reply`에는 `values`가 없고, 모두에게 `participant.left`가 간다. [예시](../../contracts/websocket/agent.confirm_request.remove_participant.json)

| `agent.confirm_request`의 `values` | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `participant_id` | string | O | 내보낼 참여자 ID | 현재 구현 |
| `nickname` | string | O | 물을 때의 닉네임 | 현재 구현 |
| `changes_invite` | boolean | O | 게스트라서 내보내면 초대 링크와 방 코드가 바뀌는지. `true`면 화면이 함께 알린다 | 현재 구현 |

**게임 바꾸기**: "게임 발로란트로 바꿔 줘"

서버가 실행하므로 `client.command`가 없다. 방장에게만 묻는다. 바꾼 뒤 모두에게 `room.updated`가 간다. [예시](../../contracts/websocket/agent.confirm_request.change_game.json)

| `agent.confirm_request`와 `agent.reply`의 `values` | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `old_game` | string 또는 null | O | 지금 게임 키. 정하지 않은 방이면 `null`. 이미 그 게임이면 묻지 않고 `new_game`과 같은 값으로 끝낸다 | 현재 구현 |
| `new_game` | string | O | 바꿀 게임 키 | 현재 구현 |

- 확인 요청은 화면과 음성 두 가지로 전달. 음성으로 읽어 주는 답은 워커가 요청자에게만 재생 (**AI 인터페이스 명세서** 5·7장)
- 방 코드 조회의 답은 `agent.reply`의 `values.room_code`로 요청자에게만 전송
- 브라우저는 같은 `command_id`를 한 번만 실행. 다시 받으면 앞의 결과를 재전송
- 여러 탭에서 확인 요청이 보이면 먼저 도착한 응답만 처리. 답이 늦었으면 `cancelled`, `CONFIRM_EXPIRED`
- `client.command_result`가 오지 않으면 완료로 표시하지 않음 (`RESULT_UNKNOWN`)
- `state`는 `done`, `clarifying`, `needs_confirm`, `rejected`, `cancelled`, `failed`. 의미는 **AI 인터페이스 명세서** 참고

## 5. 재생 시각 보고 및 미결정 사항

**청자 기기의 첫 재생 시각은 방 WebSocket으로 보내지 않는다.** 워커가 LiveKit RPC로 묻고 브라우저가 답한다([형식](livekit-audio.md#playback-rpc)). 앱이 `playback.started`를 보내던 이전 제안은 2027-01-01에 대체됐다([이유](../features/PP-25.md#5-의사결정-변경-이력)).

**임시방 연결 관리**

첫 메시지로 방 토큰을 인증한다. 서버는 기본 15초마다 Ping을 보내고, 현재 토큰으로 응답하던 마지막 소켓이 닫히면 바로 통화 접속을 확인한다. 종료를 확인하지 못하면 기본 45초간 응답을 기다린다. 소켓과 LiveKit 통화가 모두 끊긴 상태에서만 기본 60초 유예를 시작하고 만료 후 두 연결을 재확인한다. [복귀와 통화 이동](p0/room-friend-dm-file.md#임시방-복귀)으로 토큰이 교체되면 기존 소켓은 4401로 종료한다.

**미결정 사항**

- 입장 전 완료된 복제 상태는 첫 방 조회로 동기화하는 방안을 검증한다. 늦은 이벤트와 조회 결과의 순서 처리 기준은 협의한다.

**2026.12.24 개정** · 변경 이력(팀 노션)
