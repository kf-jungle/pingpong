# 채팅과 파일

[사용법과 공통값](README.md) · [04 DM](#p04) · [05 파일](#p05) · [09 프로필](#p09) · [12 메시지](#p12) · [13 번역](#p13)

<a id="p05"></a>

## 05 파일을 메시지에 붙이기

**영민은 파일 ID를 발급하고 사용 가능 여부를 확인합니다. 소희는 받은 ID로 메시지를 저장합니다.** 브라우저는 두 요청을 연결합니다.

| 순서 | 보내는 쪽 → 받는 쪽 | 보내는 값 | 받는 값 |
|---|---|---|---|
| R089 `POST /files` | 웹 → 영민 | [파일 정보](#upload) | 201 [업로드 주소와 ID](#issued) |
| `PUT {upload_url}` | 웹 → 저장소 | 파일 바이트, `Content-Type`은 R089와 동일 | 2xx 업로드 성공. 실패 시 첨부하지 않음 |
| R090 `GET /files/{file_id}` | 웹 → 영민 | 발급받은 ID. 본문 없음 | 200 [상태와 다운로드 주소](#file-detail). 열람 권한을 따로 검사 |
| R080 `POST /channels/{channel_id}/messages` | 웹 → 소희 | [보낼 메시지](#send)의 `file_ids` | 201 또는 재시도 200 [메시지](#message)의 `files` |

가령 [R089 응답](../../../contracts/examples/file-issued.json)에서 `file_id`로 `"f_1"`을 받으면 웹은 업로드와 준비 확인 후 다음 [요청](../../../contracts/examples/message-with-file.request.json)을 보냅니다. [저장 결과를 담은 W12](../../../contracts/examples/message.created.json)에서 `data.message.files[0].file_id`도 `"f_1"`입니다.

```json
{
  "client_message_id": "00000000-0000-4000-8000-000000000041",
  "text": "경로를 확인해 주세요.",
  "file_ids": ["f_1"]
}
```

발급이나 PUT 성공만으로 첨부를 허용하지 않습니다. 소희가 서버에서 확인한 발신자와 파일 ID를 영민의 검사에 넘깁니다. 파일 소유권·실제 크기·업로드 완료·`ready`를 확인한 뒤 저장합니다. 미업로드는 422 `INVALID_REQUEST`, 실제 크기 초과는 413 `FILE_TOO_LARGE`입니다. 거절 시 메시지·알림을 만들지 않습니다.

**서버 쪽을 먼저 개발할 때** 두 사람이 맞출 동기 함수의 개발용 예시는 `requireAttachments(String userId, List<String> fileIds) → List<FileResponse>`입니다. 소희는 채팅 테스트에서 이 함수만 대체합니다. `userId`는 로그인한 회원의 ID입니다. 입력 `["f_1"]`에 [W12 예시](../../../contracts/examples/message.created.json)의 `data.message.files`를 반환하도록 설정하면 됩니다. 실제 검사는 영민이 맡습니다. 한 건이라도 거절되면 부분 저장하지 않습니다. 함수 예시는 아직 서버 코드에 없습니다.

<a id="upload"></a>

### R089 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `file_name` | string | 필수 | 웹 | 선택한 파일 이름 |
| `content_type` | string | 필수 | 웹 | MIME 형식. 예를 들어 `image/png` |
| `size_bytes` | integer | 필수 | 웹 | 바이트 단위. 저장소의 실제 크기로 재검사 |

<a id="issued"></a>

### R089 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `file_id` | string | 필수 | 영민 | 일반 파일 ID. 업로드·첨부·프로필에서 같은 문자열을 사용 |
| `upload_url` | string | 필수 | 영민 | 직접 PUT할 서명 주소. 메시지에 넣지 않음 |
| `expires_at` | string | 필수 | 영민 | 업로드 주소의 UTC 만료 시각 |

<a id="file"></a>

### 메시지 안의 파일 한 개

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `file_id` | string | 필수 | 영민 | R089에서 발급한 ID |
| `file_name` | string | 필수 | 영민 | 등록된 파일 이름 |
| `content_type` | string | 필수 | 영민 | 등록된 MIME 형식 |
| `size_bytes` | integer | 필수 | 영민 | 확인한 바이트 수 |
| `status` | string | 필수 | 영민 | `pending`, `ready`, `rejected`. 새 첨부는 `ready`만 |

<a id="file-detail"></a>

### R090 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `file_id` | string | 필수 | 영민 | 요청 경로와 같은 ID |
| `file_name` | string | 필수 | 영민 | 파일 이름 |
| `content_type` | string | 필수 | 영민 | MIME 형식 |
| `size_bytes` | integer | 필수 | 영민 | 바이트 수 |
| `status` | string | 필수 | 영민 | `pending`, `ready`, `rejected` |
| `download_url` | string 또는 null | 필수 | 영민 | 미준비·차단 시 `null`. W12에는 넣지 않음 |
| `expires_at` | string 또는 null | 필수 | 영민 | 다운로드 주소의 UTC 만료 시각. 주소가 없으면 `null` |

<a id="p09"></a>

## 09 사진을 프로필에 적용하기

회원 웹 → 지호 R009 `PATCH /me` → 200 [사용자](#user). 영민의 [파일 발급](#p05) 결과가 `f_1`이면 교체 요청은 `{"avatar_file_id":"f_1"}`입니다. 사진 삭제는 `{"avatar_file_id":null}`, 사진 유지는 `{"nickname":"민수"}`처럼 사진 키를 뺍니다. 본인의 사용 가능한 이미지인지 다시 검사합니다. 사진은 아직 지원하지 않아 보내면 422 `INVALID_REQUEST`입니다. 응답 형식은 [내 정보](../p0/README.md#myprofile)를 따릅니다.

<a id="profile"></a>

### R009 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `nickname` | string | 선택 | 사용자 | 생략하면 기존 닉네임 유지 |
| `avatar_file_id` | string 또는 null | 선택 | 영민 | 웹이 파일 ID를 전달. 생략은 유지, `null`은 삭제 |
| `status` | string | 선택 | 사용자 | 생략하면 기존 활동 상태 유지 |
| `speak_lang` | string | 선택 | 사용자 | 마지막 발화 언어. 생략하면 유지 |
| `listen_lang` | string | 선택 | 사용자 | 마지막 수신 언어. 생략하면 유지 |
| `ai_processing` | boolean | 선택 | 사용자 | 계정의 AI 처리 동의. `false`면 참여 중인 방에서 퇴장 |

<a id="user"></a>

### R009 사용자와 R054 멤버·R105 DM 참여자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_id` | string | 필수 | 지호 | 회원 ID. 방 안의 `participant_id`와 구분 |
| `nickname` | string | 필수 | 지호 | 현재 프로필 이름. 식별 키로 쓰지 않음 |
| `tag` | string | 필수 | 지호 | 앞자리 0을 보존하는 숫자 네 자리 문자열 |
| `avatar_url` | string 또는 null | 필수 | 지호 | 사진이 없으면 `null` |
| `status` | string | 조건 | 지호 | [활동 상태](../p0/README.md#user). 내 정보와 친구 목록에 포함. R054 멤버와 DM 요약에는 보내지 않음 |
| `has_password` | boolean | 조건 | 지호 | 내 정보에만 포함. 다른 사람에게 전달 금지 |
| `email` | string 또는 null | 조건 | 지호 | 내 정보에만 포함. 다른 사람에게 전달 금지 |
| `speak_lang` | string 또는 null | 조건 | 지호 | 내 정보에만 포함. 마지막 발화 언어 |
| `listen_lang` | string 또는 null | 조건 | 지호 | 내 정보에만 포함. 마지막 수신 언어 |
| `ai_processing` | boolean 또는 null | 조건 | 지호 | 내 정보에만 포함. 계정에서 동의를 받은 적이 없으면 `null` |

<a id="p04"></a>

## 04 DM을 열어 메시지 보내기

회원 웹 → 지호 R105 `POST /dms` → 새 대화 201, 기존 1:1은 200 [DM](#dm). `{"user_ids":["u_2"]}`에 받은 `channel_id`가 `c_9`면 소희의 [메시지 API](#p12)는 `/channels/c_9/messages`를 씁니다. 지호는 DM 참여·연락 가능 여부를, 소희는 개별 메시지의 작성자 및 동작별 권한을 확인합니다. R105에서 연락이 허용되지 않으면 403 `CANNOT_MESSAGE`로 답합니다. 일반 글 전송 오류는 [R080](#p12)을 따릅니다.

R107 `POST /dms/{channel_id}/hide`는 본문 없이 호출합니다. 204 후 내 목록에서만 숨기고, 새 글이 오면 다시 보입니다. 한 건 조회, 그룹 이름·참여자 변경과 나가기는 [DM API](../p0/room-friend-dm-file.md#dm과-차단)에 있습니다.

<a id="room-invite"></a>

### 1:1 DM 파티 초대 연동

[친구 초대 R104](../p0/room-friend-dm-file.md#post-roomsroom_idfriend-invites) · [공통 이벤트 예시](../../../contracts/websocket/room-invite.created.json) · [저장 함수](../../../backend/src/main/java/com/pingpong/api/chat/RoomInviteMessages.java) · [권한 검사](../../../backend/src/main/java/com/pingpong/api/server/DirectMessageAccess.java)

초대 발급과 최신 상태는 PP-42가 담당한다. PP-50이 1:1 DM 및 송수신 권한을 확인하고 PP-41은 메시지와 채널 순번을 저장한다. 전송 이벤트는 W12 하나로 통일한다. 아래 함수 형태와 재시도 범위, R139·R140 번호 및 경로는 로컬 구현안으로 담당자와 최종 확인이 필요하다.

1. PP-42는 방 참여 회원·친구·초대 권한을 확인한다. PP-50에서 두 사람의 1:1 DM을 조회하거나 생성한다. 요청자가 보낸 DM ID나 발신자 ID를 사용하지 않는다.
2. PP-42는 같은 트랜잭션에서 발신자와 요청 UUID로 초대를 한 번만 발급하고, 재시도 시 같은 초대 ID와 발급 당시의 방 이름을 전달한다. 대상, 방이 달라지면 거절한다.
3. PP-41의 `RoomInviteMessages` 빈을 주입해 아래처럼 호출한다. 예외는 바깥 트랜잭션까지 전달해 초대와 메시지를 함께 취소한다.

```java
var result = roomInviteMessages.send(new RoomInviteMessages.Command(
        channelId, senderId, requestId, inviteId, roomId, roomName));
```

`requestId`는 `java.util.UUID`이고 나머지는 문자열이다. 데이터 필드로는 순서대로 `channel_id`, `sender_id`, `request_id`, `invite_id`, `room_id`, `room_name`이다. 서버 내부 호출 전용이다. R080으로 초대 타입이나 초대 내용을 지정하면 422다.

| 조건 | PP-41 동작 |
|---|---|
| 첫 저장 | `result.created()`가 참이다. `result.message()`에 최초 메시지와 순번이 담긴다. 커밋 뒤 권한을 재검사하고 각 참여자 연결에 W12만 보낸다. |
| 같은 발신자와 요청 UUID, 같은 DM과 초대 정보 | 최초 메시지와 순번을 반환한다. `created()`는 거짓이고 추가 전송도 없다. |
| 요청 UUID 재사용 시 DM, 초대 ID, 방 ID 또는 원래 이름 변경 | `INVALID_REQUEST`로 거절하고 새 순번을 소비하지 않는다. 다른 요청으로 같은 초대 ID를 저장할 수도 없다. |
| DM 발송·조회 권한 검사 | 발송 권한이 없으면 저장을 `CANNOT_MESSAGE`로 거절한다. 읽기 권한이 없으면 메시지 목록 조회를 `FORBIDDEN`으로 거절한다. 차단 후 기존 대화 조회 허용 여부는 PP-50 정책에 따른다. 발송 권한이 사라지면 실시간 전송을 중단한다. |

PP-50은 `DirectMessageAccess.peerIfAllowed(String userId, String channelId, ChannelPermission permission)` 빈을 제공한다. 참여와 차단 검사 뒤 허용된 1:1 상대 ID만 `Optional.of(peerId)`로 반환한다. 거절하면 `Optional.empty()`다. 발신자의 WRITE, 수신자의 READ를 확인하고 양쪽 상대가 일치해야 한다. DB에 없는 관계를 PP-41이 추정하지 않는다.

| 시점 | 제안한 PP-42 응답 |
|---|---|
| 수신자에게 보이는 초대 | R139 `GET /room-invites/{invite_id}/status` → 200 `{"status":"ACTIVE"}`. 방 정원, 종료, 취소 여부와 수신 권한을 조회 시점에 확인한다. `FULL`, `EXPIRED`, `REVOKED`에서는 참여할 수 없다. |
| 참여 선택 | R140 `POST /room-invites/{invite_id}/resolve` (본문 없음) → 수신자와 현재 상태 재검사 후 200 `{"status":"ACTIVE","invite_code":"…"}`. 비활성 상태면 코드 없이 상태만 반환한다. 409 `ROOM_FULL`, 410 `INVITE_EXPIRED`, 403 권한 거절도 처리한다. |
| 코드 교환 성공 | 브라우저 메모리에서만 코드를 전달한다. 기존 R025 미리보기와 동의 화면, R026 입장 절차를 유지한다. 채팅 응답·알림·브라우저 방문 기록에는 코드를 포함하지 않는다. |

<a id="dm-request"></a>

### R105 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_ids` | string[] | 필수 | 지호 | 웹에서 고른 본인 외 회원 ID. 한 명이면 1:1, 둘 이상이면 그룹 |
| `name` | string 또는 null | 선택 | 사용자 | 그룹 이름 1~26자. 1:1에는 보내지 않음 |

<a id="dm"></a>

### R105 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `channel_id` | string | 필수 | 지호 | 대화의 고유 채널 ID. 재개 시 같은 값 사용 |
| `type` | string | 필수 | 지호 | `direct` 또는 `group` |
| `name` | string 또는 null | 필수 | 지호 | 그룹 이름. `null`이면 참여자 닉네임으로 표시 |
| `members` | [user](#user)[] | 필수 | 지호 | 본인을 포함한 참여자. 사용자 정보는 프로필에서 읽음 |
| `last_message` | [message](#message) 또는 null | 필수 | 소희 | 마지막 메시지가 없으면 `null` |

### 서버 내부에서 권한을 물을 때

소희의 메시지와 지호의 DM 통화가 DM 권한 확인(지호)에 넘기는 **테스트용 입력**입니다. 실제 처리 시 유효한 세션을 사용합니다. 브라우저가 `user_id`나 권한 결과를 지정할 수 없습니다. 소희는 편집·삭제 전에 현재 작성자와 권한을 확인합니다. 실패하면 원문과 알림 상태를 유지합니다. 차단 사유를 사용자에게 노출하지 않습니다.

<a id="access"></a>

### 메시지·DM의 동작별 권한 확인

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_id` | string | 필수 | 지호 | 서버 세션의 회원 ID |
| `channel_id` | string | 필수 | 상철·지호 | 채널 또는 DM의 ID |
| `action` | string | 필수 | 호출자 | `read`, `send`, `edit`, `delete`, `call` 중 이번 동작 |
| `message_id` | string | 조건 | 소희 | 수정·삭제할 때 필수. 다른 동작에서는 생략 |

상철·지호 → 호출자 결과는 [허용 여부](channel.md#decision) 한 개입니다. `{"allowed":true}`는 요청한 동작에만 유효합니다. 서버 채널의 읽기·쓰기는 [기존 권한 함수 연결안](channel.md#p17)을 따릅니다.


<a id="p12"></a>

## 12 채널과 DM의 메시지

소희가 담당합니다. 웹이 [상철의 서버 조회](channel.md#p17) 또는 [지호의 DM](#p04)에서 받은 `channel_id`를 경로에 넣습니다. 권한 검사 후에만 메시지와 알림을 만듭니다.

| 연결 | 요청 | 응답 | 웹으로 보내는 개인 소켓 이벤트 |
|---|---|---|---|
| R079 `GET /channels/{channel_id}/messages` | [쿼리](#query), 본문 없음 | 200 [목록](#page) | 없음 |
| R080 `POST /channels/{channel_id}/messages` | [전송](#send) | 201 [메시지](#message), 중복이면 200 기존 메시지 | W12 `message.created`의 `data.message`에 같은 [메시지](#message) |
| R081 `PATCH /channels/{channel_id}/messages/{message_id}` | [수정](#edit) | 200 [수정된 메시지](#message) | W13 `message.updated`의 `data.message`에 같은 [메시지](#message) |
| R082 `DELETE /channels/{channel_id}/messages/{message_id}` | 본문 없음 | 204 | W14 `message.deleted`의 [data](#deleted) |

W12·W13의 `message` 키는 필수입니다. 읽기 권한이 있는 연결만 받습니다. 같은 전송은 응답과 이벤트 중 무엇이 먼저 와도 `message_id`로 한 건만 표시합니다. 같은 문장을 새로 보낼 때에는 새 `client_message_id`를 만듭니다.

1:1 DM은 차단 후에도 양쪽 참여자가 R079로 지난 대화를 읽을 수 있다. R080은 없는 채널과 비참여자에게 모두 403 `FORBIDDEN`을 반환한다. 어느 쪽이 차단해도 참여자의 전송은 양방향 모두 403 `CANNOT_MESSAGE`로 거절한다. 거절한 메시지는 저장하지 않는다.

저장 후에도 각 소켓에 보내기 직전에 발신자의 쓰기와 상대방의 읽기 권한을 확인한다. 이때 차단이 확인되면 양쪽에 W12와 알림을 보내지 않는다. 차단 해제 후에는 새 글부터 전달한다.

그룹 DM도 R079·R080을 사용한다. 읽거나 쓰는 동안 참여자 명단을 잠가, 나가기와 겹치면 먼저 처리된 쪽을 따른다. 참여자는 차단과 관계없이 읽고 쓰며 `direct_can_write`는 항상 `true`다. 참여자가 아니거나 없는 그룹이면 403 `FORBIDDEN`이다. 저장한 뒤 그때의 참여자를 조회하고 한 사람씩 읽기 권한을 확인해 [그룹 DM 이벤트](../../../contracts/websocket/group-message.created.json)를 보낸다. R081·R082로는 참여자가 본인 글만 수정·삭제한다. W13·W14는 그때의 참여자에게 보낸다.

[일반 DM 이벤트](../../../contracts/websocket/direct-message.created.json)는 저장을 마친 뒤 두 사람의 권한과 상대를 재확인해 전달한다. DM 초대와 일반 글은 요청 키를 공유하므로 같은 키를 다른 종류에 재사용하면 422로 거절한다.

<a id="query"></a>

### R079 쿼리

PP-41의 서버 텍스트·공지 채널과 1:1 DM은 채널별 순번을 10진 문자열로 전달한다. 과거 글은 최신순, 복구는 오름차순이다. 클라이언트는 채널별로 위치를 구분하고 응답의 커서를 그대로 사용한다. 삭제된 순번은 재사용하지 않는다.

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `before` | string | 선택 | 소희 | 이전 조회의 `next_before`. 최초에는 생략 |
| `after` | string | 선택 | 웹 | 마지막으로 연속 확인한 순번 초과. before와 동시 지정 불가 |
| `through` | string | 선택 | 웹 | after와 함께 사용. 복구할 마지막 순번 포함 |
| `limit` | integer | 선택 | 웹 | 1~100개, 기본 50개 |
| `thread_root_id` | string | 선택 | 소희 | 스레드 첫 메시지의 ID. 생략하면 일반 목록 |
| `include_threads` | boolean | 선택 | 소희 | 복구 시 스레드 전용 글 포함. 기본 false |

<a id="page"></a>

### R079 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `items` | [message](#message)[] | 필수 | 소희 | 표시할 메시지가 없으면 `[]` |
| `next_before` | string 또는 null | 필수 | 소희 | 마지막 페이지면 `null`, 다음 요청에는 `before`로 전달 |
| `next_after` | string 또는 null | 필수 | 소희 | 복구할 다음 페이지가 있으면 그 요청의 after로 전달 |
| `through` | string | 필수 | 소희 | 이번 조회의 상한. 복구 마지막 페이지 성공 시 이 위치까지 처리 완료 |
| `direct_can_write` | boolean | 조건 | 소희 | 1:1 DM에서만 반환. 참일 때만 DM 입력창을 연다. 누락 시 읽기만 가능 |

<a id="send"></a>

### R080 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `client_message_id` | string | 필수 | 웹 | 한 번의 전송마다 새 문자열을 만들고 재시도 때 유지 |
| `text` | string | 조건 | 웹 | 첨부가 없으면 공백 이외의 본문 필수 |
| `file_ids` | string[] | 조건 | 영민 | 본문이 없으면 한 개 이상 필수. 웹이 R089의 ID만 배열로 전달 |
| `reply_to_id` | string | 선택 | 소희 | 답장할 메시지 ID를 웹이 전달 |
| `thread_root_id` | string | 선택 | 소희 | 스레드 첫 메시지 ID를 웹이 전달 |
| `share_to_channel` | boolean | 선택 | 소희 | 스레드 작성 시 일반 목록에 함께 표시. 기본 false |

<a id="edit"></a>

### R081 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `text` | string | 필수 | 웹 | 수정할 본문 |

<a id="deleted"></a>

### W14 data

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `channel_id` | string | 필수 | 상철·지호 | 해당 채널 또는 DM |
| `message_id` | string | 필수 | 소희 | 해당 메시지와 표시 중인 번역을 함께 제거 |

<a id="member-joined"></a>

### 새 멤버 환영 글 `MEMBER_JOINED`

누가 서버에 처음 들어오면 서버가 [고른 채널](../rest.md#server-onboarding)에 [메시지 한 건](../../../contracts/websocket/member-joined.created.json)을 저장하고 W12로 보낸다. 상철(PP-107)이 만든다.

- `author`는 들어온 멤버, `text`는 환영 문구다. 문구가 없으면 빈 문자열이다.
- 다른 글처럼 순번을 받고 R079로 다시 조회한다. 채널을 읽을 수 있는 멤버만 받는다.
- 화면은 "하루님이 들어왔어요"와 환영 문구를 보여 준다. 문구에 멘션 모양이 있어도 W17을 보내지 않고, 웹은 알림을 띄우지 않는다.
- 일반 글이 아니므로 R081로 고치거나 R082로 지울 수 없다. 404 `NOT_FOUND`로 거절한다.
- 반응을 추가하거나 취소할 수 있다. 고정은 403으로 거절한다.
- 나갔다가 다시 들어오면 새로 보낸다.

<a id="message"></a>

### R079·R080·R081·W12·W13·DM에서 공통으로 쓰는 메시지

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `message_id` | string | 필수 | 소희 | 서버에서 저장 시 발급. 재시도 때 재발급 금지 |
| `channel_seq` | string | 필수 | 소희 | 채널 안에서 커밋 순서를 나타내는 양의 정수 문자열 |
| `message_type` | string | 조건 | 소희·상철 | `ROOM_INVITE`, `PIN_NOTICE` 또는 [`MEMBER_JOINED`](#member-joined). 일반 글은 생략한다. |
| `room_invite` | [room_invite](#invite-fields) | 조건 | 소희 | `ROOM_INVITE`일 때만 포함한다. [최신 상태는 별도로 확인한다](#room-invite). |
| `channel_id` | string | 필수 | 상철·지호 | 상철의 채널 또는 지호의 DM에서 받은 값 |
| `author` | [author](#author) | 필수 | 소희 | 인증된 발신자의 공개 정보만 조립 |
| `text` | string | 필수 | 소희 | 저장된 본문. 첨부만 있거나 환영 문구가 없으면 빈 문자열 |
| `lang` | string | 필수 | 소희 | 메시지 언어 코드 |
| `reply_to_id` | string 또는 null | 필수 | 소희 | 답장이 아니면 `null` |
| `thread_root_id` | string 또는 null | 필수 | 소희 | 스레드가 아니면 `null` |
| `files` | [file](#file)[] | 필수 | 영민 | 확인한 첨부만 포함. 없으면 `[]` |
| `reactions` | [reaction](#reaction)[] | 필수 | 소희 | 없으면 `[]` |
| `pin_notice` | object | 조건 | 소희 | 고정 이력은 원문의 target_id, target_seq(문자열), released(해제 여부)를 포함한다. text는 빈 문자열이고 author는 고정한 사람이다. |
| `reaction_version` | integer | 조건 | 소희 | 글별 반응 변경 순번. 최초 0은 생략한다. |
| `pinned` | boolean | 필수 | 소희 | 고정 여부 |
| `edited_at` | string 또는 null | 필수 | 소희 | 수정 전에는 `null`, 수정 후 UTC |
| `created_at` | string | 필수 | 소희 | 서버가 저장한 UTC 시각 |

<a id="invite-fields"></a>

### DM에 저장하는 파티 초대

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `invite_id` | string | 필수 | 영민 | 최신 상태 확인과 코드 교환에 사용 |
| `room_id` | string | 필수 | 영민 | 초대를 발급한 방 |
| `room_name` | string | 필수 | 영민 | 발급 당시 이름. 멘션을 해석하지 않는다. |
| `status` | string | 필수 | 소희 | 최초 값 `ACTIVE`. 참여 가능 여부는 조회 시점에 다시 판정한다. |

<a id="author"></a>

### 작성자

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `user_id` | string | 필수 | 지호 | 세션에서 확인한 회원 ID |
| `nickname` | string | 필수 | 지호 | 작성자의 표시 이름 |

<a id="reaction"></a>

### 반응 한 개

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `emoji` | string | 필수 | 소희 | 반응 문자 |
| `count` | integer | 필수 | 소희 | 해당 반응의 개수 |
| `mine` | boolean | 필수 | 소희 | 읽는 사람 기준. 개인별로 조립하고 다른 사람의 값을 복사하지 않음 |

<a id="p13"></a>

## 13 메시지 번역

소희 → 상철 R083 `POST /channels/{channel_id}/translations` → 200 [결과](#translations). `{"message_ids":["m_1","m_2"],"lang":"en"}`에서 두 번째 번역만 실패하면 `{"message_id":"m_2","status":"failed","text":null}`입니다. 원문 전송을 다시 하지 않습니다.

<a id="translate"></a>

### R083 요청

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `message_ids` | string[] | 필수 | 소희 | 저장한 메시지 ID의 순서 있는 배열 |
| `lang` | string | 필수 | 웹 | 사용자가 선택한 목표 언어 |

<a id="translations"></a>

### R083 응답

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `items` | [translated](#translated)[] | 필수 | 상철 | 요청과 같은 순서로 ID마다 한 건씩 반환 |

<a id="translated"></a>

### 번역 한 건

| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |
|---|---|---|---|---|
| `message_id` | string | 필수 | 소희 | 상철이 받은 ID를 그대로 반환. 원문 수정·삭제 또는 언어 변경 후에는 폐기 |
| `status` | string | 필수 | 상철 | `ok` 또는 `failed` |
| `text` | string 또는 null | 필수 | 상철 | 성공이면 번역문, 실패면 `null` |

[메시지 예시](../p0/consent-voice-message.md) · [DM·파일 예시](../p0/room-friend-dm-file.md) · [프로필 예시](../p0/auth-profile-call.md) · [번역 예시](../p0/glossary-server-translation.md)

<a id="thread-share"></a>

### PP-60 답장과 스레드 공유

- 같은 대화의 일반 글을 인용한다. [인용 예시](../../../contracts/chat/reply.response.json)의 `quote`에는 원문 순번, 작성자 닉네임, 앞 160자와 수정 여부가 들어간다. 원문 삭제 시 reply_to_id만 유지한다. 답글은 같은 스레드 안에서 인용한다.
- 루트는 일반 텍스트 한 단계만 허용한다. 살아 있는 답글 수가 양수일 때 `reply_count`를 준다. 삭제한 루트는 답글이 남아 있을 때만 `deleted=true`, 빈 본문, 익명 작성자 표시로 남기고 답글을 허용한다. 다른 채널 참조와 삭제 글 직접 인용은 404다.
- R150 PUT /channels/{channel_id}/messages/{message_id}/share는 답글 작성자와 현재 쓰기 권한을 확인한다. 성공하면 200과 같은 ID의 Message를 반환한다. 일반 글은 422, 접근 거절은 403, 없는 글은 404다. 이미 공유했다면 새 순번이나 이벤트를 만들지 않는다.
- `shared`는 채널에도 공개된 답글이다. 사후 공유는 `shared_later`와 기존 순번 `thread_seq`를 함께 준다. 채널 목록에서는 공유 시점의 새 순번을, 스레드 목록에서는 원래 순번을 channel_seq로 쓴다. 복구는 ID로 합치고 사후 공유를 다시 알리지 않는다.
- 개인은 `<@u_id>`, 역할은 `<@&r_id>`, 전체는 `@everyone`, 채널은 `<#c_id>`로 쓴다. 코드 안에서는 효과가 없다. 역할은 같은 서버에서 열람 가능한 멤버로 한정해 본인을 빼고 수신자별 `role_mention`만 전달한다. 재접속 시 수정된 본문으로 새 멘션 알림을 만들지 않는다. 수신 설정은 [알림 설정](../rest.md)을 따른다.
