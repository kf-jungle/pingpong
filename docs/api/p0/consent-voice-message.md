# P0 요청·응답: 동의·목소리 샘플·메시지 (소희, 12개)

> 팀 노션 문서를 옮긴 사본이다. 노션 마지막 수정: 2026-12-24 16:55. 내용은 노션에서 고친 뒤 이 파일에 반영한다.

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

네 항목을 모두 보낸다. `voice_sample: false`는 정상적인 선택으로 저장하고 그대로 반환한다. 필드 누락 또는 `null`은 `422 INVALID_REQUEST`다.

**성공**

- `200` 변경한 전체 동의 상태 반환

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `ai_processing` | boolean | O | AI 음성 처리 동의. 발화 시 필수 | 명세 |
| `voice_use` | boolean | O | 통화에 내 목소리 사용 동의. 발화 시 필수이며 샘플 등록·복제와 별개 | PP-13 로컬 변경 |
| `voice_sample` | boolean | O | 목소리 샘플 사용 동의. `false`면 샘플 사용에 동의하지 않은 것으로 저장 | 명세 |
| `transcript` | boolean | O | 대화 기록 저장 동의 | 명세 |

```json
{
  "ai_processing": true,
  "voice_use": true,
  "voice_sample": false,
  "transcript": false
}
```

**응답**

`Consents` 객체를 반환한다.

```json
{
  "ai_processing": true,
  "voice_use": true,
  "voice_sample": false,
  "transcript": false
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 422 | `CONSENT_REQUIRED` | 발화 시 `ai_processing` 또는 `voice_use` 미동의 |

**참고**

- 발화 여부는 방 토큰으로 확인한다. 듣기만 입장한 경우 `ai_processing`, `voice_use`, `voice_sample`은 `false`로 유지하고 `transcript`만 변경할 수 있다. 음성 항목을 켜면 `422 INVALID_REQUEST`다.
- 통화 중 필수 동의를 철회할 때의 처리는 미정이다. 상위 페이지 "팀 확인이 필요한 항목" 10번 참고.

### POST /voice-samples

목소리 녹음 등록, S3 업로드 주소 발급. 인증: User/Guest

**성공**

- `201` 녹음 정보 등록. 아직 업로드된 상태는 아님

**요청**

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `file_name` | string | O | 파일 이름 | 명세(검토 중) |
| `content_type` | string | O | MIME 형식 | 명세(검토 중) |
| `size_bytes` | integer | O | 파일 크기(바이트) | 명세(검토 중) |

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
| `voice_sample_id` | string | O | 목소리 샘플 ID. 입장 요청의 `voice_sample_id`에 사용 | 명세(검토 중) |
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
- 서버는 입장할 때 소유자, 업로드 여부, 실제 크기를 확인한다. 확인에 실패했을 때의 응답은 상위 페이지 "팀 확인이 필요한 항목" 8번 참고.
- 게스트의 녹음은 방이 끝나면 삭제한다.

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

**성공**

- `200` 조회 성공. 메시지가 없으면 `items`는 빈 배열

## 쿼리 파라미터

| 필드 | 타입 | 필수 | 설명 | 구분 |
|---|---|---|---|---|
| `before` | string | X | 이전 응답의 `next_before` 값. 첫 조회에서는 생략 | 명세 |
| `limit` | integer | X | 한 번에 받을 개수. 기본값과 최댓값은 미정 | 명세 |
| `thread_root_id` | string | X | 지정하면 해당 스레드의 메시지만 조회 | 명세 |

**응답**

| 필드 | 타입 | 항상 포함 | 설명 | 구분 |
|---|---|---|---|---|
| `items` | `Message` 배열 | O | 최신 메시지부터 정렬 | 제안 |
| `next_before` | string 또는 null | O | 다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` | 제안 |

```json
{
  "items": [
    {
      "message_id": "m_1",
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
  "next_before": "m_1"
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

메시지 수정. 인증: 작성자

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
| 403 | `FORBIDDEN` | 작성자가 아님 |
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 채널 전체에 WebSocket `message.updated`를 보낸다.

### DELETE /channels/{channel_id}/messages/{message_id}

메시지 삭제. 인증: 작성자/Owner

**성공**

- `204` 삭제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 작성자도 서버 소유자도 아님 |
| 404 | `NOT_FOUND` | 없거나 이미 삭제된 메시지 |

**참고**

- 채널 전체에 WebSocket `message.deleted`를 보낸다.

## 반응과 고정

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
| `items` | `Message` 배열 | O | 고정한 메시지. 없으면 빈 배열 | 제안 |

```json
{
  "items": [
    {
      "message_id": "m_1",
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
      "pinned": true,
      "edited_at": null,
      "created_at": "2026-12-30T12:00:00Z"
    }
  ]
}
```

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 채널에 접근할 수 없음 |

### PUT /channels/{channel_id}/messages/{message_id}/pin

메시지 고정. 인증: Owner/DM 참여자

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

메시지 고정 해제. 인증: Owner/DM 참여자

**성공**

- `204` 해제 완료. 응답 본문 없음

**실패**

| 상태 | 코드 | 발생하는 경우 |
|---|---|---|
| 403 | `FORBIDDEN` | 고정 권한이 없음 |
| 404 | `NOT_FOUND` | 없거나 삭제된 메시지 |

**참고**

- 채널 전체에 WebSocket `pin.updated`를 보낸다.
