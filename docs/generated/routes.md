# 코드와 연동표의 경로 대조

빌드할 때 Spring 컨트롤러의 단일 HTTP 매핑과 [API 연동표](../api-integration.md)의 R·I 행을 대조한다. 경로 변수 이름은 무시한다. P1·P2 담당은 제안이다. 경로가 있어도 501 응답일 수 있다. 화면·소켓·GPU 운영은 [전체 역할](../guide/responsibilities.md)에서 확인한다.

## 별도 행이 없는 경로 10

연동 ID 누락과 담당자 부재는 구분한다. 게스트 세션은 [인증](../features/identity/README.md), 게스트 동의는 [입장 설정](../features/onboarding/README.md), 샘플·복제는 [목소리](../features/voice/README.md)에서 먼저 확인한다. 이 연결은 확인 순서이며 새 담당 배정은 아니다.

| 코드 | 연동 ID | 연동표 담당 | 구분 |
|---|---|---|---|
| [POST /guest-sessions](../../backend/src/main/java/com/pingpong/api/auth/GuestSessionController.java#L28) | — | — | — |
| [POST /guest-consents](../../backend/src/main/java/com/pingpong/api/consent/GuestConsentController.java#L52) | — | — | — |
| [PUT /guest-consents/{entryId}/transcript](../../backend/src/main/java/com/pingpong/api/consent/GuestConsentController.java#L66) | — | — | — |
| [GET /rooms/{room_id}/participants/me/voice-sample](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java#L34) | — | — | — |
| [PUT /rooms/{room_id}/participants/me/voice-sample](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java#L39) | — | — | — |
| [POST /voice-samples/{id}/recognize](../../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L34) | — | — | — |
| [POST /voice-samples/{id}/preview](../../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L52) | — | — | — |
| [POST /internal/voice-clones/check](../../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L62) | — | — | — |
| [POST /internal/voice-clones/reference](../../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java#L70) | — | — | — |
| [GET /voice-samples/{id}/availability](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleController.java#L64) | — | — | — |

## 경로 중복 또는 담당 확인 0

해당 없음

## 코드에서 찾지 못한 행 0

해당 없음

## 대응하는 경로

| 코드 | 연동 ID | 연동표 담당 | 구분 |
|---|---|---|---|
| [POST /agent/messages](../../backend/src/main/java/com/pingpong/api/agent/AgentController.java#L33) | R129 | 상철 | P1 |
| [POST /rooms/{room_id}/transcripts](../../backend/src/main/java/com/pingpong/api/agent/AgentController.java#L48) | R130 | 상철 | P2 |
| [DELETE /rooms/{room_id}/transcripts/current](../../backend/src/main/java/com/pingpong/api/agent/AgentController.java#L63) | R131 | 상철 | P2 |
| [POST /bots](../../backend/src/main/java/com/pingpong/api/agent/BotController.java#L31) | R132 | 상철 | P2 |
| [POST /bots/{bot_id}/token](../../backend/src/main/java/com/pingpong/api/agent/BotController.java#L46) | R133 | 상철 | P2 |
| [PUT /servers/{server_id}/bots/{bot_id}](../../backend/src/main/java/com/pingpong/api/agent/BotController.java#L61) | R134 | 상철 | P2 |
| [DELETE /servers/{server_id}/bots/{bot_id}](../../backend/src/main/java/com/pingpong/api/agent/BotController.java#L76) | R135 | 상철 | P2 |
| [POST /rooms/draft](../../backend/src/main/java/com/pingpong/api/agent/RoomDraftController.java#L36) | R021 | 상철 | P0 |
| [POST /rooms/{room_id}/invite-message](../../backend/src/main/java/com/pingpong/api/agent/RoomDraftController.java#L52) | R027 | 상철 | P0 |
| [POST /internal/voice-commands](../../backend/src/main/java/com/pingpong/api/agent/VoiceCommandController.java#L37) | I02 | 상철 | 내부 |
| [GET /servers/{server_id}/audit-logs](../../backend/src/main/java/com/pingpong/api/audit/AuditLogController.java#L29) | R128 | 지호 | P2 |
| [GET /auth/google](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L45) | R001 | 지호 | P0 |
| [GET /auth/google/callback](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L72) | R002 | 지호 | P0 |
| [POST /auth/email/code](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L95) | R003 | 지호 | P0 |
| [POST /auth/signup](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L121) | R004 | 지호 | P0 |
| [POST /auth/password/login](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L141) | R005 | 지호 | P0 |
| [POST /auth/password/reset](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L162) | R006 | 지호 | P0 |
| [POST /auth/logout](../../backend/src/main/java/com/pingpong/api/auth/AuthController.java#L178) | R007 | 지호 | P0 |
| [POST /internal/ai-events](../../backend/src/main/java/com/pingpong/api/call/AiEventController.java#L40) | I01 | 지호 | 내부 |
| [POST /dms/{channel_id}/call](../../backend/src/main/java/com/pingpong/api/call/DirectCallController.java#L46) | R111 | 지호 | P0 |
| [POST /calls/{room_id}/accept](../../backend/src/main/java/com/pingpong/api/call/DirectCallController.java#L73) | R112 | 지호 | P0 |
| [POST /calls/{room_id}/decline](../../backend/src/main/java/com/pingpong/api/call/DirectCallController.java#L92) | R113 | 지호 | P0 |
| [POST /webhooks/livekit](../../backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java#L61) | R030 | 지호 | P0 |
| [POST /rooms/{room_id}/livekit-token](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java#L60) | R035 | 지호 | P0 |
| [PATCH /rooms/{room_id}/participants/me/settings](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java#L85) | R034 | 지호 | P0 |
| [GET /rooms/{room_id}/metrics](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java#L108) | R038 | 지호 | P0 |
| [GET /rooms/{room_id}/streams/{participant_id}/viewers](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java#L128) | R114 | 지호 | P2 |
| [DELETE /rooms/{room_id}/streams/{participant_id}/viewers/{viewer_id}](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java#L145) | R115 | 지호 | P2 |
| [GET /servers/{server_id}/automod](../../backend/src/main/java/com/pingpong/api/chat/AutomodController.java#L30) | R119 | 소희 | P2 |
| [PUT /servers/{server_id}/automod](../../backend/src/main/java/com/pingpong/api/chat/AutomodController.java#L45) | R120 | 소희 | P2 |
| [GET /channels/{channel_id}/messages](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L43) | R079 | 소희 | P0 |
| [POST /channels/{channel_id}/messages](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L82) | R080 | 소희 | P0 |
| [PATCH /channels/{channel_id}/messages/{message_id}](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L101) | R081 | 소희 | P0 |
| [DELETE /channels/{channel_id}/messages/{message_id}](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L121) | R082 | 소희 | P0 |
| [GET /messages/search](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L140) | R091 | 소희 | P1 |
| [POST /channels/{channel_id}/messages/bulk-delete](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java#L160) | R121 | 소희 | P2 |
| [PUT /channels/{channel_id}/messages/{message_id}/reactions/{emoji}](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java#L36) | R084 | 소희 | P0 |
| [DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji}](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java#L57) | R085 | 소희 | P0 |
| [GET /channels/{channel_id}/pins](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java#L74) | R086 | 소희 | P0 |
| [PUT /channels/{channel_id}/messages/{message_id}/pin](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java#L91) | R087 | 소희 | P0 |
| [DELETE /channels/{channel_id}/messages/{message_id}/pin](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java#L111) | R088 | 소희 | P0 |
| [POST /channels/{channel_id}/scheduled-messages](../../backend/src/main/java/com/pingpong/api/chat/ScheduledMessageController.java#L31) | R092 | 소희 | P1 |
| [GET /me/scheduled-messages](../../backend/src/main/java/com/pingpong/api/chat/ScheduledMessageController.java#L46) | R093 | 소희 | P1 |
| [DELETE /me/scheduled-messages/{scheduled_id}](../../backend/src/main/java/com/pingpong/api/chat/ScheduledMessageController.java#L61) | R094 | 소희 | P1 |
| [GET /gifs/search](../../backend/src/main/java/com/pingpong/api/chat/StickerController.java#L28) | R095 | 소희 | P1 |
| [GET /stickers](../../backend/src/main/java/com/pingpong/api/chat/StickerController.java#L43) | R096 | 소희 | P1 |
| [PUT /rooms/{room_id}/participants/me/consents](../../backend/src/main/java/com/pingpong/api/consent/RoomConsentController.java#L43) | R029 | 소희 | P0 |
| [GET /dms](../../backend/src/main/java/com/pingpong/api/dm/DmController.java#L33) | R106 | 영민 | P0 |
| [POST /dms](../../backend/src/main/java/com/pingpong/api/dm/DmController.java#L54) | R105 | 영민 | P0 |
| [POST /dms/{channel_id}/hide](../../backend/src/main/java/com/pingpong/api/dm/DmController.java#L69) | R107 | 영민 | P0 |
| [POST /files](../../backend/src/main/java/com/pingpong/api/file/FileController.java#L39) | R089 | 영민 | P0 |
| [GET /files/{file_id}](../../backend/src/main/java/com/pingpong/api/file/FileController.java#L57) | R090 | 영민 | P0 |
| [GET /blocks](../../backend/src/main/java/com/pingpong/api/friend/BlockController.java#L30) | R108 | 영민 | P0 |
| [PUT /blocks/{user_id}](../../backend/src/main/java/com/pingpong/api/friend/BlockController.java#L46) | R109 | 영민 | P0 |
| [DELETE /blocks/{user_id}](../../backend/src/main/java/com/pingpong/api/friend/BlockController.java#L62) | R110 | 영민 | P0 |
| [GET /friend-requests](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L29) | R099 | 영민 | P0 |
| [POST /friend-requests](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L49) | R098 | 영민 | P0 |
| [POST /friend-requests/{request_id}/accept](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L66) | R100 | 영민 | P0 |
| [POST /friend-requests/{request_id}/decline](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L82) | R101 | 영민 | P0 |
| [GET /friends](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L94) | R102 | 영민 | P0 |
| [DELETE /friends/{user_id}](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L110) | R103 | 영민 | P0 |
| [POST /rooms/{room_id}/friend-invites](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java#L128) | R104 | 영민 | P0 |
| [GET /games](../../backend/src/main/java/com/pingpong/api/game/GameController.java#L27) | R040 | 상철 | P0 |
| [POST /games/drafts](../../backend/src/main/java/com/pingpong/api/game/GameController.java#L45) | R047 | 상철 | P1 |
| [GET /glossary](../../backend/src/main/java/com/pingpong/api/glossary/GlossaryController.java#L35) | R041 | 상철 | P0 |
| [GET /glossary-sets](../../backend/src/main/java/com/pingpong/api/glossary/GlossaryController.java#L54) | R049 | 상철 | P1 |
| [POST /glossary-sets](../../backend/src/main/java/com/pingpong/api/glossary/GlossaryController.java#L69) | R050 | 상철 | P1 |
| [GET /rooms/{room_id}/glossary](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java#L46) | R042 | 상철 | P0 |
| [POST /rooms/{room_id}/glossary](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java#L72) | R043 | 상철 | P0 |
| [POST /rooms/{room_id}/glossary/preview](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java#L100) | R044 | 상철 | P0 |
| [DELETE /rooms/{room_id}/glossary/{term_id}](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java#L121) | R048 | 상철 | P1 |
| [POST /rooms/{room_id}/glossary-sets](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java#L142) | R051 | 상철 | P1 |
| [GET /servers/{server_id}/members](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L31) | R072 | 영민 | P1 |
| [PUT /servers/{server_id}/members/{user_id}/roles/{role_id}](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L46) | R077 | 영민 | P1 |
| [DELETE /servers/{server_id}/members/{user_id}/roles/{role_id}](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L64) | R078 | 영민 | P1 |
| [PUT /servers/{server_id}/members/{user_id}/timeout](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L82) | R122 | 영민 | P2 |
| [DELETE /servers/{server_id}/members/{user_id}/timeout](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L98) | R123 | 영민 | P2 |
| [DELETE /servers/{server_id}/members/{user_id}](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L114) | R124 | 영민 | P2 |
| [GET /servers/{server_id}/bans](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L129) | R125 | 영민 | P2 |
| [PUT /servers/{server_id}/bans/{user_id}](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L144) | R126 | 영민 | P2 |
| [DELETE /servers/{server_id}/bans/{user_id}](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java#L159) | R127 | 영민 | P2 |
| [GET /servers/{server_id}/roles](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L33) | R073 | 영민 | P1 |
| [POST /servers/{server_id}/roles](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L48) | R074 | 영민 | P1 |
| [PATCH /servers/{server_id}/roles/{role_id}](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L63) | R075 | 영민 | P1 |
| [DELETE /servers/{server_id}/roles/{role_id}](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L79) | R076 | 영민 | P1 |
| [GET /channels/{channel_id}/permissions](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L95) | R065 | 영민 | P1 |
| [PUT /channels/{channel_id}/permissions](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java#L110) | R066 | 영민 | P1 |
| [GET /me/notification-settings](../../backend/src/main/java/com/pingpong/api/notification/NotificationSettingController.java#L29) | R019 | 소희 | P1 |
| [PATCH /me/notification-settings](../../backend/src/main/java/com/pingpong/api/notification/NotificationSettingController.java#L44) | R020 | 소희 | P1 |
| [GET /me/privacy](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L31) | R013 | 지호 | P1 |
| [PATCH /me/privacy](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L46) | R014 | 지호 | P1 |
| [GET /me/sessions](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L61) | R015 | 지호 | P1 |
| [DELETE /me/sessions/{session_id}](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L76) | R016 | 지호 | P1 |
| [GET /me/settings](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L91) | R017 | 지호 | P1 |
| [PATCH /me/settings](../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java#L106) | R018 | 지호 | P1 |
| [GET /me](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java#L35) | R008 | 지호 | P0 |
| [PATCH /me](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java#L53) | R009 | 지호 | P0 |
| [PUT /me/password](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java#L70) | R010 | 지호 | P0 |
| [GET /users/{user_id}](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java#L86) | R011 | 지호 | P1 |
| [PATCH /servers/{server_id}/members/me](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java#L101) | R012 | 지호 | P1 |
| [POST /reports](../../backend/src/main/java/com/pingpong/api/report/ReportController.java#L31) | R116 | 영민 | P2 |
| [GET /servers/{server_id}/reports](../../backend/src/main/java/com/pingpong/api/report/ReportController.java#L46) | R117 | 영민 | P2 |
| [PATCH /reports/{report_id}](../../backend/src/main/java/com/pingpong/api/report/ReportController.java#L61) | R118 | 영민 | P2 |
| [PUT /rooms/{room_id}/participants/me/call](../../backend/src/main/java/com/pingpong/api/room/RoomCallStateController.java#L35) | R138 | 영민 | P0 |
| [GET /rooms](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L72) | R023 | 영민 | P0 |
| [POST /rooms](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L104) | R022 | 영민 | P0 |
| [GET /rooms/{room_id}](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L126) | R024 | 영민 | P0 |
| [PATCH /rooms/{room_id}](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L146) | R031 | 영민 | P0 |
| [POST /rooms/{room_id}/invite-code](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L163) | R032 | 영민 | P0 |
| [DELETE /rooms/{room_id}/participants/me](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L184) | R028 | 영민 | P0 |
| [DELETE /rooms/{room_id}/participants/{participant_id}](../../backend/src/main/java/com/pingpong/api/room/RoomController.java#L206) | R033 | 영민 | P0 |
| [GET /invites/{code}](../../backend/src/main/java/com/pingpong/api/room/RoomInviteController.java#L43) | R025 | 영민 | P0 |
| [POST /invites/{code}/join](../../backend/src/main/java/com/pingpong/api/room/RoomInviteController.java#L79) | R026 | 영민 | P0 |
| [GET /room-sessions/current](../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryController.java#L42) | R136 | 영민 | P0 |
| [POST /room-sessions/resume](../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryController.java#L63) | R137 | 영민 | P0 |
| [POST /servers/{server_id}/categories](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java#L37) | R055 | 상철 | P0 |
| [POST /servers/{server_id}/channels](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java#L58) | R056 | 상철 | P0 |
| [PATCH /channels/{channel_id}](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java#L76) | R063 | 상철 | P1 |
| [DELETE /channels/{channel_id}](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java#L91) | R064 | 상철 | P1 |
| [POST /channels/{channel_id}/join](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java#L116) | R057 | 상철 | P0 |
| [GET /servers](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L34) | R053 | 상철 | P0 |
| [POST /servers](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L50) | R052 | 상철 | P0 |
| [GET /servers/{server_id}](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L68) | R054 | 상철 | P0 |
| [PATCH /servers/{server_id}](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L83) | R069 | 상철 | P1 |
| [POST /servers/{server_id}/clone](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L98) | R067 | 상철 | P1 |
| [PUT /servers/{server_id}/onboarding](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L113) | R068 | 상철 | P1 |
| [POST /servers/{server_id}/join](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L130) | R070 | 상철 | P1 |
| [GET /discover/servers](../../backend/src/main/java/com/pingpong/api/server/ServerController.java#L148) | R071 | 상철 | P1 |
| [GET /servers/{server_id}/invites](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java#L32) | R059 | 상철 | P0 |
| [POST /servers/{server_id}/invites](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java#L48) | R058 | 상철 | P0 |
| [DELETE /servers/{server_id}/invites/{code}](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java#L59) | R060 | 상철 | P0 |
| [GET /server-invites/{code}](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java#L78) | R061 | 상철 | P0 |
| [POST /server-invites/{code}/join](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java#L97) | R062 | 상철 | P0 |
| [POST /channels/{channel_id}/translations](../../backend/src/main/java/com/pingpong/api/translation/MessageTranslationController.java#L37) | R083 | 상철 | P0 |
| [GET /rooms/{room_id}/utterances/{utterance_id}/back-translation](../../backend/src/main/java/com/pingpong/api/translation/UtteranceController.java#L36) | R045 | 상철 | P1 |
| [POST /rooms/{room_id}/utterances/{utterance_id}/reports](../../backend/src/main/java/com/pingpong/api/translation/UtteranceController.java#L56) | R046 | 상철 | P1 |
| [GET /admin/usage](../../backend/src/main/java/com/pingpong/api/usage/UsageController.java#L28) | R039 | 영민 | P1 |
| [GET /me/limits](../../backend/src/main/java/com/pingpong/api/usage/UsageController.java#L43) | R097 | 영민 | P2 |
| [POST /voice-samples](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleController.java#L51) | R036 | 소희 | P0 |
| [DELETE /voice-samples/{voice_sample_id}](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleController.java#L75) | R037 | 소희 | P0 |
