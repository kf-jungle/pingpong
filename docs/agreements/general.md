# 일반 기능을 연결할 때 맞출 19가지

**두 담당자가 다르게 구현하면 상대의 요청이 실패하거나 권한·저장 건수·최종 상태가 달라지는 부분**을 정합니다. 표의 오른쪽 열은 두 사람이 같은 입력으로 확인할 결과입니다. 내부 함수 분리, 화면 상태, 개인 캐시, 로그 형식과 재시도 간격은 각자 정합니다.

[누가 어떤 값을 만들어서 보내나요?](../api/general/README.md) · [파일 담당자 없이 첨부 개발하기](../api/general/README.md#mock)

[소희·영민](#chat)　[영민·지호](#call)　[소희·상철](#channel)　[소희·지호](#socket)　[영민·상철](#server)　[지호·상철](#private)　[공유 함수](#functions)　[예시로 검사하기](#check)

- R·W 번호는 [연동표](../api-integration.md), E·N·V는 [기능 사이의 연결](README.md)입니다. 기존 연결 27개를 사용자 동작 19개로 묶고, 여러 동작에 쓰는 [E07](#state)은 따로 적었습니다. 미구현 항목도 아래 기준으로 양쪽을 개발합니다. 실제 연동 여부는 연동표에서 확인합니다.
- [기존 API 형식](../api/README.md)과 [담당 변경 이력](../decisions/README.md)을 따릅니다. 직접 호출하는 함수는 인수·반환값·오류·비동기 여부만 맞춥니다. JSON 필드는 `snake_case`, 시각은 UTC ISO 8601입니다. 생략과 `null`을 구분합니다. 응답의 `code`로 오류를 구분합니다.
- 방 이벤트는 `/ws/rooms/{room_id}`, 개인 알림은 `/ws/me`로 보냅니다. 방 안에서 요청한 개인 명령은 방 소켓에서 요청자에게만 답합니다. 저장이 필요한 변경은 확정 뒤 수신 권한이 있는 연결에만 `{type, data}`를 전달합니다. 끊긴 동안의 재전송을 가정하지 않습니다.

<a id="chat"></a>

## 소희 · 영민 — 입장과 메시지

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 01 입장 [필드](../api/general/room.md#p01) · [E01](README.md#e01) | 소희가 R022·R026에 `notice_version="room-entry-v6"`, `terms_accepted=true`, `speak_lang`, `listen_lang`과 `consents`를 보냅니다. 영민은 약관·`ai_processing=true`·중복·정원을 검사합니다. | `voice_sample`과 `transcript`는 각각 `false`여도 입장합니다. 응답 유실에 대비해 최초 요청부터 [선택 필드 `request_id`](../../contracts/room/invite-join-retry.request.json)를 넣고 재시도할 때 세션·경로·본문을 유지합니다. 마지막 자리를 채운 요청을 다시 보내도 기존 참여자 한 명, W01 한 건입니다. |
| 02 복귀 [필드](../api/general/room.md#p02) · [E04](README.md#e04) | 소희가 영민의 R136에서 받은 `participant_id`와 `session_version`을 R137의 `expected_participant_id`와 `expected_session_version`으로 보냅니다. `confirm_transfer`는 자동 복귀 시 `false`, 이동 확인 후에만 `true`입니다. | 새 방 토큰으로 인증하고 R024를 다시 조회합니다. W01을 다시 보내지 않습니다. 이전 소켓의 늦은 종료가 새 구독을 닫지 않습니다. 상태가 바뀌면 이전 이동 승인을 재사용하지 않습니다. |
| 03 샘플 동의 철회 [필드](../api/general/room.md#p03) · [E08](README.md#e08) | 소희의 R029에서 `voice_sample=false`가 확정되면 영민의 방 상태에도 `voice_clone_on=false`와 `voice_sample_id=null`을 반영합니다. | 철회 전에 시작한 등록이 뒤늦게 성공해도 복제를 다시 켜지 않습니다. 철회 뒤 재입장하거나 이전 탭에서 변경해도 같습니다. [동시 변경 확인](../guide/entry.md#a1) |
| 04 DM과 권한 [필드](../api/general/chat.md#p04) · [N06](README.md#n06)·[N12](README.md#n12) | 지호의 R105가 반환한 `channel_id`로 소희가 채널과 같은 메시지 API를 사용합니다. 조회·전송·수정·삭제는 동작별로 권한을 검사합니다. | R107은 본인 목록에서만 숨깁니다. 상대에게 보낼 수 없으면 `403 CANNOT_MESSAGE`를 반환하고 차단 여부는 알리지 않습니다. 거절된 요청의 저장·W12·멘션 알림은 모두 0건입니다. |
| 05 첨부 [필드](../api/general/chat.md#p05) · [N08](README.md#n08) | 영민이 R089에서 발급한 주소로 웹이 직접 PUT합니다. 소희는 R080의 `file_ids` 배열에 일반 파일의 `file_id`를 넣습니다. 영민은 소유자·업로드 완료·실제 크기·준비 상태를 검사합니다. | `ready`만 첨부합니다. 미업로드는 `422 INVALID_REQUEST`, 실제 한도 초과는 `413 FILE_TOO_LARGE`입니다. R090은 미준비 파일에 `download_url=null`을 줍니다. 음성 샘플 ID는 첨부할 수 없습니다. |

<a id="call"></a>

## 영민 · 지호 — 방과 통화

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 06 참여자와 토큰 [필드](../api/general/room.md#p06) · [E02](README.md#e02)·[E06](README.md#e06) | 게스트는 생성 전 `POST /guest-sessions`, 초대 입장 전 R025로 세션을 확보합니다. 영민이 참여자를 저장하면 지호가 [방·통화 토큰](../../contracts/room.entry.response.json)을 발급합니다. | `room_token`은 방 API·소켓, `livekit_token`은 미디어 연결에 씁니다. 사람의 LiveKit `identity`는 `participant_id`입니다. 닉네임이 같아도 두 사람을 구별합니다. |
| 07 통화 종료와 퇴장 [필드](../api/general/room.md#p07) · [E05](README.md#e05) | 지호가 R030의 서명과 사람의 연결 종료를 확인합니다. 영민이 방에 남아 있는지 판정합니다. R138은 `participant_sid`와 `expected_session_version`을 확인합니다. | `target=room`은 자리를 유지하고 R028은 퇴장합니다. 웹훅만으로 퇴장을 확정하지 않습니다. 이전 연결이 뒤늦게 끊겨도 새 자리가 남습니다. 409면 재조회하고 503이면 상태를 유지합니다. [복귀 규격](../api/p0/room-friend-dm-file.md#임시방-복귀) |
| 08 개인 통화 [필드](../api/general/channel.md#p08) · [N10](README.md#n10) | 지호가 1:1 DM 참여와 연락 가능 여부를 확인하고 `channel_id`로 R111을 시작하고, W21의 `room_id`로 수신자의 R112·R113을 처리합니다. | 수락은 W22, 거절은 W23의 `declined`입니다. 이미 종료된 통화에 응답하면 `410 CALL_ENDED`입니다. 거절해도 DM은 남습니다. |
| 09 프로필 사진 [필드](../api/general/chat.md#p09) · [N09](README.md#n09) | 영민의 R089가 발급한 사용 가능한 이미지의 `file_id`를 지호의 R009 `avatar_file_id`로 넘깁니다. 사진 수정 권한도 확인합니다. | 사진 필드 생략은 기존 사진 유지, `null`은 삭제, 새 ID는 교체입니다. 닉네임만 바꾸면 사진은 그대로입니다. |
| 10 제재와 감사 [필드](../api/general/channel.md#p10) · [N13](README.md#n13) | 영민이 R126·R127을 확정한 뒤 [내부 전달 예시](../../contracts/examples/moderation.applied.json)대로 지호에게 넘깁니다. 차단은 `ban`, 해제는 `unban`입니다. 재전달은 같은 `action_id`, 새 집행은 새 ID를 씁니다. | 지호의 R128에서 같은 조치는 두 번 전달돼도 한 건입니다. 같은 경고로 두 번 제재하지 않고 거절을 성공으로 세지 않습니다. 원문·토큰은 전달하지 않습니다. |

<a id="channel"></a>

## 소희 · 상철 — 초대와 채팅

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 11 초대 진입 [필드](../api/general/room.md#p11) · [E09](README.md#e09) | 상철이 초대 링크에서 추출한 값 또는 여섯 자리 입력 코드를 문자열로 전달합니다. 소희는 같은 코드로 R025를 조회하고 사용자가 확정하면 R026을 보냅니다. | `012345`의 첫 0이 남습니다. 미리보기는 자리를 예약하지 않습니다. 다른 초대로 이동하면 앞선 조회 결과를 버립니다. |
| 12 채널 메시지 [필드](../api/general/chat.md#p12) · [N05](README.md#n05) | 상철의 R054가 준 `channel_id`를 소희의 R079·R080에 씁니다. 발신자가 전송마다 만든 `client_message_id`는 같은 전송을 재시도할 때만 유지합니다. | 같은 발신자·채널·전송 ID의 같은 요청은 최초 201, 재전송 200과 같은 `message_id`입니다. R079·R080·W12가 어떤 순서로 와도 한 건만 보이고, 같은 문장을 새로 보내면 두 건입니다. |
| 13 번역 [필드](../api/general/chat.md#p13) · [N07](README.md#n07) | 소희가 R083에 `message_ids`와 `lang`을 보냅니다. 상철은 요청 순서로 `message_id`, `status`, `text`를 돌려줍니다. 화면은 배열 위치에 의존하지 않고 메시지 ID와 요청 당시의 원문·언어를 대조합니다. | HTTP 200에서도 일부 항목은 `failed`, `skipped`, `limited`와 `text=null`일 수 있습니다. 원문은 유지하고 재전송하지 않습니다. W13 수정·W14 삭제 전의 번역은 버립니다. |
| 14 개인 명령과 방 알림 [필드](../api/general/commands.md#p14) · [N03](README.md#n03)·[V06](README.md#v06) | 상철이 보낸 W27 확인 요청과 W30 실행 요청에 소희가 각각 W28과 W31로 답합니다. 각 쌍의 `command_id`를 유지합니다. W05는 방에 보낼 `action`과 `term`만 담습니다. | 승인·실행 결과는 요청자 전용입니다. W31이 오지 않으면 성공으로 표시하지 않습니다. 승인·저장된 용어 변경은 해당 방에만 알립니다. [프레임 예시](../api/websocket.md) |

<a id="socket"></a>

## 소희 · 지호 — 인증과 기기 제어

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 15 방 소켓 [필드](../api/general/room.md#p15) · [E03](README.md#e03) | 소희가 첫 프레임으로 [auth](../../contracts/websocket/auth.request.json)에 `room_token`을 담습니다. 지호가 제공한 토큰 조회 결과를 소희가 경로의 방과 대조합니다. 화면은 [auth.ok](../../contracts/websocket/auth.ok.json) 뒤에만 이벤트를 반영합니다. | 인증 전과 다른 방에는 이벤트 0건입니다. `ROOM_TOKEN_INVALID`는 재입장, `/ws/me`의 `LOGIN_REQUIRED`는 로그인입니다. 다른 방 토큰은 `FORBIDDEN`으로 종료합니다. [인증·종료 코드](../api/websocket-auth.md) |
| 16 통화 설정 [필드](../api/general/commands.md#p16) · [V18](README.md#v18)·[N14](README.md#n14)·[V14](README.md#v14) | 지호의 R034는 발화·수신 언어와 통역 설정을 바꿉니다. 음색은 소희의 [`PUT /rooms/{room_id}/participants/me/voice-sample`](../api/voice-sample.md)에서만 바꿉니다. 오버레이는 기존 통화를 제어하고 W06은 상태를 알립니다. | [기존 결정](../decisions/README.md)에 따라 R034의 과거 예시에 복제 필드가 있어도 변경 요청에는 넣지 않습니다. 조회값은 유지합니다. 오버레이나 장애 알림이 두 번째 통화·재생을 시작하지 않습니다. |

<a id="server"></a>

## 영민 · 상철 — 채널과 방 설정

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 17 채널 접근 [필드](../api/general/channel.md#p17) · [N04](README.md#n04)·[N11](README.md#n11) | 상철이 서버·채널·사용자 ID와 동작을 전달하면 영민이 멤버·역할 권한을 확인합니다. 읽기·쓰기·접속·발언은 각각 판정합니다. R057은 음성 채널의 `channel_id`를 받고 방 참여 결과를 반환합니다. | 읽을 수 있어도 쓰기나 발언이 허용되지는 않습니다. R057과 W25는 같은 음성 채널을 가리킵니다. 이후 방 API는 응답의 `room_id`를 씁니다. |
| 18 방 코드와 용어 저장 [필드](../api/general/commands.md#p18) · [N02](README.md#n02)·[V17](README.md#v17) | 상철의 `get_invite_code`는 영민의 `room_code_view` 판정 후 현재 코드만 요청자에게 돌려줍니다. R043 저장 시 방 상태의 `glossary_version`은 저장한 용어집을 가리킵니다. | 미발급이면 미발급으로 안내하고 R032를 호출하지 않습니다. 새 용어의 저장과 워커의 적용을 구분합니다. 최신 버전을 확인하지 못했으면 적용 완료로 표시하지 않습니다. |

<a id="private"></a>

## 지호 · 상철 — 통역과 접하는 지점

| 연결 | 주고받는 값과 책임 | 함께 확인할 결과 |
|---|---|---|
| 19 발화와 비공개 명령 [필드](../api/general/commands.md#p19) · [V05](README.md#v05)·[N01](README.md#n01) | 지호가 발화 시작 때 읽은 용어집을 상철의 인식·번역에 함께 사용합니다. 받아쓴 말에서 개인 명령은 통역하지 않고 명령 처리로 넘기고, 이어진 일반 대화는 통역합니다. | 발화 중 v7에서 v8로 바뀌어도 그 발화에는 v7을 씁니다. 명령인지 확실하지 않으면 실행하지 않습니다. 질문에 답할 차례의 첫 문장은 답인지 몰라도 넘기고, 답이 아니면 통역합니다. 명령·응답이 다른 사람의 통역음이나 자막에 섞이거나, 명령에 이어진 일반 대화가 통역에서 빠지면 실패입니다. 명령하는 원음은 막지 않습니다. [들리는 범위](../features/permissions.md#d2) |

<a id="state"></a>

[공유 상태 E07](README.md#e07)의 [필드](../api/general/commands.md#state)를 참고합니다. 서버 A만 DB와 Redis를 갱신합니다. 워커 C는 [방 상태](../../contracts/redis/state.json)의 `version`이 건너뛰면 다시 조회하고 `glossary_version`에 맞는 [용어집](../../contracts/redis/glossary.json)을 읽습니다.

<a id="functions"></a>

## 서로 호출하는 함수

아래는 현재 서버에서 담당자가 달라지는 호출입니다. `disconnect`의 연결 정리를 제외하면 호출한 자리에서 결과를 확인합니다. 아직 연결할 함수가 없는 구간은 위 표의 HTTP 요청·응답과 소켓 예시로 양쪽을 따로 개발합니다.

- **01·06 입장**　참여자를 저장한 뒤 [`RoomTokenService.issueTokens(roomId, participantId)`](../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java)를 호출해 `RoomTokens`를 받습니다. 같은 입장 요청의 응답을 복구할 때는 새 참여자를 만들지 않습니다.
- **02 복귀**　[`RoomTokenService.replace(participant, expectedHash, until)`](../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java)는 새 `RoomTokens`를 반환합니다. 교체 조건이 달라지면 `ROOM_SESSION_CHANGED`로 중단합니다.
- **03 동의**　[`RoomParticipation.updateConsents(participant, consents)`](../../backend/src/main/java/com/pingpong/api/room/RoomParticipation.java)의 `Optional<Boolean>` 값은 게스트 여부입니다. `false`도 성공입니다. 비어 있거나 [저장 중 토큰이 교체](../../backend/src/main/java/com/pingpong/api/consent/RoomConsentService.java)됐으면 `ROOM_TOKEN_INVALID`로 변경을 취소합니다.
- **07 퇴장**　퇴장 확정 후 [`CallConnectionService.disconnect(roomId, participantId)`](../../backend/src/main/java/com/pingpong/api/call/CallConnectionService.java)를 호출합니다. `void` 반환 시점에 비동기 통화 정리가 끝났다고 가정하지 않습니다. 단순 단절에는 호출하지 않습니다.
- **14 용어 변경**　저장 후 [`RoomEventPublisher.publishGlossaryUpdated(roomId, action, term)`](../../backend/src/main/java/com/pingpong/api/websocket/RoomEventPublisher.java)를 한 번 호출합니다. W05의 `action`은 `upsert` 또는 `delete`입니다. `void` 반환은 청자의 수신 확인을 뜻하지 않습니다.
- **15 소켓**　[`RoomTokenService.find(token)`](../../backend/src/main/java/com/pingpong/api/auth/RoomTokenService.java)의 `Optional<RoomParticipant>`가 비어 있으면 거부합니다. 값이 있어도 [소켓 담당자](../../backend/src/main/java/com/pingpong/api/websocket/RoomWebSocketHandler.java)가 경로의 방과 비교하고 `RoomParticipation.isActive(roomId, participantId)`로 참여를 확인합니다.

<a id="check"></a>

## 예시로 확인하기

저장소 루트에서 `node --test docs/agreements/general.test.mjs`로 [예시 간 계약 테스트](general.test.mjs)를 실행합니다. [공용 JSON](../../contracts/README.md)과 [P0 요청·응답 예시](../api/p0/README.md)를 두 담당자가 같은 입력으로 사용할 수 있는지 검사합니다. 예시의 ID와 숫자는 테스트 데이터입니다. 19개 구간의 예시를 필드표와 대조합니다. 조건부 키와 동작은 해당 사례에 적은 범위까지 검사합니다. 10번의 Mock은 제재가 확정된 뒤 감사 담당자에게 넘기는 값만 정합니다. R128의 공개 응답이나 보관 기간은 정하지 않습니다. 실제 권한 검사·경합·기기 동작은 위 표의 결과를 양쪽에서 확인합니다.

통역의 내부 판단과 합성·재생은 [통역 흐름](../architecture/voice-flow.md), 지연·품질·배포·부하 조건 N15~N18은 [운영과 측정](../features/operations.md)을 따릅니다.

## 담당자끼리 결정할 사항

[열린 안건](../guide/issues.md#shared) 중 위 표와 직접 연결된 세 가지입니다.

- **03 · A1 소희·영민·지호**　샘플 등록과 동의 철회가 겹칠 때 어느 단계에서 권한을 최종 확인할까요?
- **18 · B3 네 명**　워커가 최신 용어집을 읽지 못하면 이전 버전을 어디까지 허용하고, 화면에 지연을 어떻게 알릴까요?
- **19 · D2 네 명**　QA에서 써 본 뒤에도 명령하는 원음을 막지 않고 둘까요?
