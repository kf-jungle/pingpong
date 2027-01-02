# P0 요청·응답: 동의·목소리 샘플·메시지 (소희, 12개)

> 팀 노션 문서(2026-12-24 16:55 수정본)에서 옮겼다. 지금은 이 파일이 기준이며, API나 이벤트를 바꾸는 PR에서 함께 고친다.

P0 API 12개다.

| 메서드 | 경로 | 설명 | 성공 | 응답 본문 |
|---|---|---|---|---|
| PUT | `/rooms/{room_id}/participants/me/consents` | 동의 항목 변경 | 200 | 있음 |
| POST | `/voice-samples` | 목소리 녹음 등록, S3 업로드 주소 발급 | 201 | 있음 |
| DELETE | `/voice-samples/{voice_sample_id}` | 목소리 녹음과 특징값 삭제 | 204 | 없음 |
| GET | `/channels/{channel_id}/messages` | 메시지 목록 | 200 | 있음 |
| POST | `/channels/{channel_id}/messages` | 메시지 전송 | 201, 200 | 있음 |
| PATCH | `/channels/{channel_id}/messages/{message_id}` | 메시지 수정 | 200 | 있음 |
| DELETE | `/channels/{channel_id}/messages/{message_id}` | 메시지 삭제 | 204 | 없음 |
| PUT | `/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | 이모지 반응 추가 | 204 | 없음 |
| DELETE | `/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | 내 이모지 반응 취소 | 204 | 없음 |
| GET | `/channels/{channel_id}/pins` | 고정 메시지 목록 | 200 | 있음 |
| PUT | `/channels/{channel_id}/messages/{message_id}/pin` | 메시지 고정 | 204 | 없음 |
| DELETE | `/channels/{channel_id}/messages/{message_id}/pin` | 메시지 고정 해제 | 204 | 없음 |

## 동의와 목소리 샘플

### PUT /rooms/{room_id}/participants/me/consents

동의 항목 변경. 인증: Participant

세 항목을 모두 보낸다. `voice_sample: false`는 정상적인 선택으로 저장하고 그대로 반환한다. 필드 누락 또는 `null`은 `422 INVALID_REQUEST`다.

**성공**

- `200` 변경한 전체 동의 상태 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `ai_processing` | boolean | O | 통화 중 음성 사용 및 AI 통역 처리 동의. 필수 | 명세 |
| `voice_sample` | boolean | O | 목소리 샘플 사용 동의. `false`면 샘플 사용에 동의하지 않은 것으로 저장 | 명세 |
| `transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |

```json
{
  "ai_processing": true,
  "voice_sample": false,
  "transcript": false
}
```

**응답**

`Consents` 객체를 반환한다.

```json
{
  "ai_processing": true,
  "voice_sample": false,
  "transcript": false
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 401 | `ROOM_TOKEN_INVALID` | 토큰이 무효이거나 퇴장한 참여자 |
| 422 | `CONSENT_REQUIRED` | `ai_processing` 미동의 |

**참고**

- 현재 참여자의 세 동의 값과 변경 이력을 한 번에 저장한다. 샘플 사용 동의를 철회하면 해당 방의 복제 설정을 끄고 샘플 ID 연결을 해제한다.
- 통화 중 필수 동의를 철회할 때의 처리는 미정이다. 상위 페이지 "팀 확인이 필요한 항목" 10번 참고.

### POST /voice-samples

[PP-22 등록·미리 듣기·방별 복제 설정과 보관 기한](../voice-sample.md)

목소리 녹음 등록, S3 업로드 주소 발급. 인증: User/Guest

**성공**

- `201` 녹음 정보 등록. 아직 업로드된 상태는 아님

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `file_name` | string | O | 영문·숫자·`_`·`-` 1~100자와 확장자 `.wav` 또는 `.webm` | 현재 구현 |
| `content_type` | string | O | 확장자에 따라 `audio/wav` 또는 `audio/webm` | 현재 구현 |
| `size_bytes` | integer | O | [등록 검사](../../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleController.java) 기준 1~2,097,152바이트. Java `Long`, 소수·문자열 불가 | 현재 구현 |

```json
{
  "file_name": "voice.webm",
  "content_type": "audio/webm",
  "size_bytes": 48000
}
```

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `voice_sample_id` | string | O | 목소리 샘플 ID. 임시방은 입장 후 [전용 PUT](../voice-sample.md#설정과-보관)으로 연결 | 명세(검토 중) |
| `upload_url` | string | O | S3 업로드용 서명 URL(Presigned URL) | 명세(검토 중) |
| `expires_at` | string(UTC 시각) | O | 업로드 주소 만료 시각 | 명세(검토 중) |

```json
{
  "voice_sample_id": "vs_123",
  "upload_url": "<S3 업로드 주소>",
  "expires_at": "2026-12-30T12:10:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 413 | `FILE_TOO_LARGE` | 녹음 크기 한도 초과 |
| 422 | `INVALID_REQUEST` | 허용하지 않는 녹음 형식 |

**참고**

- 브라우저가 `upload_url`에 `PUT`으로 파일을 직접 올린다. `Content-Type`은 요청에 적은 `content_type`과 같아야 한다. [Amazon S3 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
- 임시방 생성·초대 입장 요청에는 샘플 ID를 넣지 않는다. 등록 후 사용 가능 여부, 방별 선택, 회원·게스트별 정리 시점은 [샘플 설정과 보관](../voice-sample.md#설정과-보관)을 따른다.

### DELETE /voice-samples/{voice_sample_id}

목소리 녹음과 특징값 삭제. 인증: 본인

**성공**

- `204` 삭제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 없거나 내 것이 아닌 샘플 |

## 메시지

### GET /channels/{channel_id}/messages

메시지 목록. 인증: Channel

PP-41에서 서버 문자·공지 채널을 지원한다. 전체 필드는 [채팅 연동 계약](../general/chat.md#query)을 따른다. 1:1과 그룹 DM도 같은 경로를 쓰며 [채널과 DM의 메시지](../general/chat.md#p12)의 참여·차단 규칙을 따른다. 답장과 스레드의 전송·공유는 [PP-60 계약](../general/chat.md#thread-share)을 따른다. 파일 첨부는 권한 연동 전까지 지정 시 422로 거절한다.

**성공**

- `200` 조회 성공. 메시지가 없으면 `items`는 빈 배열

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `after` | string | X | 복구 시작 순번 제외. before와 함께 쓰지 않는다 | PP-41 |
| `through` | string | X | after 조회의 상한 포함. 생략하면 최신 순번 | PP-41 |
| `limit` | integer | X | 기본 50개, 1~100개 | 명세 |
| `thread_root_id` | string | X | 지정하면 해당 스레드의 메시지만 조회 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Message` 배열 | O | 최신순, after 조회는 오래된 순 | PP-41 |
| `next_before` | string 또는 null | O | 다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` | PP-41 |
| `next_after` | string 또는 null | O | 복구 다음 페이지 위치 | PP-41 |
| `through` | string | O | 마지막 페이지까지 성공하면 이 순번까지 복구 완료 | PP-41 |

```json
{
  "items": [
    {
      "message_id": "m_1",
      "channel_seq": "12",
      "channel_id": "c_1",
      "author": {
        "user_id": "u_1",
        "nickname": "민수"
      },
      "text": "9시에 모여요 <@u_2>",
      "lang": "ko",
      "reply_to_id": null,
      "thread_root_id": null,
      "files": [],
      "reactions": [
        {
          "emoji": "👍",
          "count": 2,
          "mine": true
        }
      ],
      "pinned": false,
      "edited_at": null,
      "created_at": "2026-12-30T12:00:00Z"
    }
  ],
  "next_before": "12",
  "next_after": null,
  "through": "12"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 채널에 접근할 수 없음 |

**참고**

- WebSocket이 끊긴 동안 놓친 메시지를 채울 때도 이 API를 쓴다.

### POST /channels/{channel_id}/messages

메시지 전송. 인증: Channel

PP-41에서 본문은 공백 외 문자를 포함해 최대 4,000 UTF-16 단위다. client_message_id는 1~128자이며 발신자와 채널이 같은 요청에서 본문이 달라지면 422 INVALID_REQUEST다. 작성자와 언어는 회원 정보에서 얻고 발화 언어 미설정 시 ko를 쓴다. 신규 저장 커밋 이후에만 W12·W17을 발송한다.

**성공**

- `201` 메시지 생성
- `200` 같은 `client_message_id`로 이미 만든 메시지 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `client_message_id` | string | O | 브라우저가 만든 고유 ID. 재전송할 때 같은 값을 보내면 중복 저장하지 않음 | 명세 |
| `text` | string | X | 본문. 첨부 파일이 없으면 필수 | 명세 |
| `reply_to_id` | string | X | 답장할 메시지 ID | 명세 |
| `thread_root_id` | string | X | 스레드 첫 메시지 ID | 명세 |
| `file_ids` | string 배열 | X | 첨부할 파일 ID. `POST /files`로 등록한 값 | 제안 |

```json
{
  "client_message_id": "<UUID>",
  "text": "9시에 모여요 <@u_2>",
  "file_ids": []
}
```

**응답**

`Message` 객체를 반환한다.

```json
{
  "message_id": "m_1",
  "channel_seq": "12",
  "channel_id": "c_1",
  "author": {
    "user_id": "u_1",
    "nickname": "민수"
  },
  "text": "9시에 모여요 <@u_2>",
  "lang": "ko",
  "reply_to_id": null,
  "thread_root_id": null,
  "files": [],
  "reactions": [],
  "pinned": false,
  "edited_at": null,
  "created_at": "2026-12-30T12:00:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `INVALID_REQUEST` | 본문과 첨부가 모두 없음, 업로드되지 않은 파일 |
| 403 | `FORBIDDEN` | 공지 채널 등 쓰기 권한이 없음 |
| 403 | `CANNOT_MESSAGE` | DM 상대에게 보낼 수 없음. 차단 여부는 알리지 않음 |
| 413 | `FILE_TOO_LARGE` | 실제 업로드된 파일이 크기 한도 초과 |

**참고**

- 채널 전체에 WebSocket `message.created`를 보내고, 멘션한 사용자에게 `mention.created`를 보낸다.

### PATCH /channels/{channel_id}/messages/{message_id}

일반 텍스트에 한해 현재 읽기·쓰기 권한이 있는 작성자만 수정한다. 같은 본문으로 재요청하면 시각을 바꾸거나 이벤트를 다시 보내지 않는다.

**성공**

- `200` 수정한 메시지 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `text` | string | O | 새 본문 | 명세 |

```json
{
  "text": "10시에 모여요 <@u_2>"
}
```

**응답**

`Message` 객체를 반환한다.

```json
{
  "message_id": "m_1",
  "channel_seq": "12",
  "channel_id": "c_1",
  "author": {
    "user_id": "u_1",
    "nickname": "민수"
  },
  "text": "10시에 모여요 <@u_2>",
  "lang": "ko",
  "reply_to_id": null,
  "thread_root_id": null,
  "files": [],
  "reactions": [
    {
      "emoji": "👍",
      "count": 2,
      "mine": true
    }
  ],
  "pinned": false,
  "edited_at": "2026-12-30T12:03:00Z",
  "created_at": "2026-12-30T12:00:00Z"
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 작성자 또는 채널 권한 확인 실패 |
| 403 | `CANNOT_MESSAGE` | DM 쓰기 제한 |
| 404 | `NOT_FOUND` | 해당 채널에 없거나 삭제된 글 또는 초대 카드 |
| 422 | `INVALID_REQUEST` | 공백뿐인 본문·널 문자 포함 본문 또는 4천 자 초과 |

**참고**

- 커밋 후 현재 열람자에게 [message.updated](../../../contracts/websocket/message.updated.json)를 보낸다. 기존 순번을 유지하고 새 멘션 알림을 만들지 않는다.

### DELETE /channels/{channel_id}/messages/{message_id}

일반 텍스트 삭제. 채널 읽기가 필요하다. 작성자와 서버 소유자는 삭제할 수 있다. 그 외에는 현재 서버에서 `manage_messages`를 위임받고 대상의 최고 역할이 본인과 같거나 낮을 때만 허용한다. 서버 소유자와 현재 역할을 확인할 수 없는 탈퇴자는 위임 삭제 대상에서 제외한다. 기본 관리자는 사용자 정의 역할보다 높지만 위임 없이 타인 글을 삭제할 수 없다. 1:1 DM은 차단 후에도 본인 글을 삭제할 수 있다. 그룹 DM은 참여자가 본인 글만 삭제한다. 초대 카드는 대상에서 제외한다.

**성공**

- `204` 삭제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 읽기 권한 없음 또는 작성자·소유자·위임 삭제 조건 미충족 |
| 404 | `NOT_FOUND` | 없거나 이미 삭제된 메시지 |

**참고**

- 커밋 후 현재 열람자에게 [message.deleted](../../../contracts/websocket/message.deleted.json)를 보낸다. 원문은 목록과 복구 결과에서 빠진다. 순번과 중복 전송 키는 재사용하지 않는다.

## 반응과 고정

모든 동작에 채널 열람 권한이 필요하다. 읽기 전용 공지에서도 반응을 바꿀 수 있다. 단, 해당 서버에서 타임아웃 중에는 반응 추가·취소와 고정·해제를 모두 403으로 거절하고 can_react, can_pin, can_unpin을 거짓으로 반환한다. 고정 목록과 반응 참여자는 계속 조회할 수 있다. 차단된 1:1 DM에서는 두 사람 모두 기존 내 반응 취소와 고정 해제만 할 수 있다. 권한이 없으면 403, 없는 글·삭제된 글은 404, 지원하지 않는 이모지는 422다. 허용 목록은 👍 👎 ❤️ 😂 😢 ✅이고 ❤는 ❤️로 처리한다. 같은 글에 다른 종류도 추가할 수 있다.

### GET /channels/{channel_id}/messages/{message_id}/reactions/{emoji}

R149. URL 인코딩한 이모지에 반응한 사용자를 등록순으로 읽는다. 선택 쿼리 `limit`은 1~100(기본 50), `after`는 직전 마지막 항목의 cursor(첫 요청 생략)다. 200 응답은 items와 more를 포함한다. [참여자 예시](../../../contracts/chat/reaction-people.response.json)


### PUT /channels/{channel_id}/messages/{message_id}/reactions/{emoji}

이모지 반응 추가. 인증: Channel

**성공**

- `204` 추가 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 요청 본문은 없다. `{emoji}`는 URL 인코딩한다. 이미 반응했어도 204를 반환한다.
- 바뀐 개수는 WebSocket `reaction.updated`로 채널 전체에 보낸다.

### DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji}

내 이모지 반응 취소. 인증: 본인

**성공**

- `204` 취소 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 반응하지 않은 상태여도 204를 반환한다. 바뀐 개수는 WebSocket `reaction.updated`로 보낸다.

### GET /channels/{channel_id}/pins

고정 메시지 목록. 인증: Channel

**성공**

- `200` 조회 성공

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Message` 배열 | O | 최신 고정순, 최대 10건 | 명세 |
| `can_pin` | boolean | O | 고정 가능 | 명세 |
| `can_unpin` | boolean | O | 해제 가능 | 명세 |
| `can_react` | boolean | O | 반응 추가 가능 | 명세 |

[고정 목록 예시](../../../contracts/chat/pins.response.json)

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 채널에 접근할 수 없음 |

### PUT /channels/{channel_id}/messages/{message_id}/pin

메시지 고정. 인증: Owner/고정 권한/DM 참여자

일반 글과 초대만 고정한다. 같은 상태를 재요청하면 204이며 알림을 추가하지 않는다. 11번째 새 고정은 409 PIN_LIMIT_REACHED로 거절한다. 고정 알림은 채팅 이력에 저장하며 W16으로 전달한다. 해제 시 해당 알림만 해제 상태로 바꾸고 다시 고정하면 새 알림을 남긴다. 원문을 삭제하면 연결된 알림과 반응을 제거한다.

**성공**

- `204` 고정 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 고정 권한이 없음 |
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 요청 본문은 없다. 채널 전체에 WebSocket `pin.updated`를 보낸다.

### DELETE /channels/{channel_id}/messages/{message_id}/pin

메시지 고정 해제. 인증: Owner/고정 권한/DM 참여자

**성공**

- `204` 해제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 고정 권한이 없음 |
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 채널 전체에 WebSocket `pin.updated`를 보낸다.
