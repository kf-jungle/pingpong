# Server channels: design for AI agents

Read this before writing code that touches servers, channels, channel messages, DMs, roles or channel permissions. The short Korean version for people is [상시 서버와 채널](../features/chat.md#server). If this page and the code differ, trust the code and fix this page in the same PR.

- Owner: 상철 (`Shirokuma0704`). Issue: PP-32.
- Schema: [`V20261229_1710__create_server_channels.sql`](../../backend/src/main/resources/db/migration/V20261229_1710__create_server_channels.sql)
- Access check: [`ChannelAccess`](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java)
- Create and read servers, categories and channels (PP-57): [`ServerService`](../../backend/src/main/java/com/pingpong/api/server/ServerService.java), tests in [`ServerServiceTests`](../../backend/src/test/java/com/pingpong/api/server/ServerServiceTests.java)
- Invite links (PP-59): [`ServerInviteService`](../../backend/src/main/java/com/pingpong/api/server/ServerInviteService.java), tests in [`ServerInviteTests`](../../backend/src/test/java/com/pingpong/api/server/ServerInviteTests.java)
- Public servers (PP-106): `ServerService.discover` and `ServerService.join`, tests in [`PublicServerTests`](../../backend/src/test/java/com/pingpong/api/server/PublicServerTests.java). An invite link and a public server are the only two ways into someone else's server, and both end in `ServerService.admit`
- Rules, welcome message and copying a server (PP-107): [`ServerOnboardingService`](../../backend/src/main/java/com/pingpong/api/server/ServerOnboardingService.java) and `ServerService.copy`, tests in [`ServerOnboardingTests`](../../backend/src/test/java/com/pingpong/api/server/ServerOnboardingTests.java). `admit` publishes `MemberJoined`, and the chat package posts the welcome message
- Web menu: [`ServerSwitch`](../../frontend/src/features/channel/ServerSwitch.tsx) switches servers, [`ServerChannels`](../../frontend/src/features/channel/ServerChannels.tsx) lists the channels. The address (`server_id`, `channel_id`) alone decides what is open
- Working example and tests: [`ChannelAccessTests`](../../backend/src/test/java/com/pingpong/api/server/ChannelAccessTests.java)

## Model

| Table | One row is | Notes |
|---|---|---|
| `servers` | a server | `owner_user_id` is the only place that says who owns it. `visibility` starts as `private`, `game` is the optional main game ([PP-106](#pp-106)). Also holds the join rules, the welcome message settings and `members_can_invite` ([PP-107](#pp-107)) |
| `server_members` | one member of one server | includes the owner. No channel column. Keeps which version of the rules the member agreed to and last read ([PP-107](#pp-107)) |
| `server_invites` | one invite link | [PP-59](#pp-59). Ended links stay, so a deleted link answers 410 and an unknown one 404 |
| `server_member_roles` | one assigned role for one server member | [PP-102](#pp-102) supports only `admin`. Ownership stays in `servers` |
| `server_custom_roles` | a [server-defined role](#pp-103) | Name, color, position and three permissions: manage members, manage channels, create invites |
| `server_custom_role_assignments` | a member holding one server-defined role | Both references include the server ID. Leaving or deleting the role removes the assignment |
| `server_role_delegations` | one explicit operation delegated to a custom role | [PP-104](../features/permissions.md#pp-104) keeps these separate from existing permissions. No rows are created automatically. Deleting a role removes its delegations |
| `channel_permission_settings` | one configured server channel | [PP-104](../features/permissions.md#pp-104). Stores visibility even after the last rule disappears |
| `channel_permission_grants` | one allow or deny rule for everyone, administrators, a custom role or a member | Deleting a role or removing a member clears the corresponding grants |
| `channel_categories` | a heading that groups channels | belongs to one server |
| `channels` | a server channel or a DM | `type`: `text`, `voice`, `announcement`, `direct`, `group` |

- A DM is a `channels` row with `server_id` null and `type` `direct` or `group`. Messages therefore reference `channel_id` only and never need to know which kind it is.
- The database generates the IDs (`s_`, `cat_`, `c_`, `r_`). Read them with `RETURNING`.
- Create a server and its owner's member row in one transaction. A deferred foreign key rejects the commit if the owner is not in `server_members`, and also if someone removes the owner from it.
- Categories and channels are listed by `created_at`. Insert them with `clock_timestamp()`. The column default is the start of the transaction, so everything a template creates would share one time and come back in random order.
- [`ServerTemplate`](../../backend/src/main/java/com/pingpong/api/server/ServerTemplate.java) holds the starting channels. It is read once, when the server is created, and is not stored.

## Access rule

Call `ChannelAccess.require(userId, channelId, permission)` before the action. It throws `FORBIDDEN`, or `CANNOT_MESSAGE` when a 1:1 DM member may not write because of a block. Call it in the same transaction that saves the message, so a block cannot slip in between. Use `can(...)` when you need a boolean. Order of checks:

1. No such channel, or a user who is not a member of the server or the DM: deny. The answer is the same in each case, so it does not reveal whether the channel exists.
2. Server owner: allow everything.
3. Members of a 1:1 DM: `READ` is always allowed. `WRITE` is denied to both when either one blocked the other. `DmAccess` in `com.pingpong.api.dm` answers this through `DirectMessageAccess`.
4. Configured server channels use [PP-104](../features/permissions.md#pp-104) for each action. Check the user first, then their custom roles and administrator role together (any allow wins), then everyone. Deny if no rule applies. A private channel never grants access to everyone. Sending a message requires both READ and WRITE after evaluating each action separately.
5. Members of a group DM and members of unconfigured server channels: `READ` is allowed everywhere. `WRITE` is allowed everywhere except `announcement`. Blocks do not affect a group.

Creating a category or a channel is for the owner only. `ServerService` checks this through the `server_member_access` view. Managing an existing channel uses `ServerAccess.requireManageChannel` instead. The web shows the add buttons from `can_create_channel` in `GET /servers/{server_id}` and does not work out ownership itself.

Inviting people uses `ServerAccess.canInvite`: every member while `servers.members_can_invite` is true, which is the default. When the owner turns it off, only the owner, administrators and members whose role has `create_invites` may invite. A link works only while its creator still passes this check.

Saving and deleting a server glossary uses `ServerAccess.requireManageGlossary`: the owner, administrators and members whose role has `manage_glossary`. Any current member may read one. `GlossarySets` decides reading in one SQL condition.

## Do not break these

- Keep one place that decides. Do not repeat the member, owner or channel type check in another service or in SQL elsewhere.
- Ask for a permission, never for a role name. No `if (role == ADMIN)` and no level name such as a supporter tier in code.
- The owner passes before any other rule. Roles and channel settings cannot take a permission away from the owner.
- Do not add a member list per channel for server channels. One forgotten row would let a person who left keep reading.
- A server owner has no access to DMs between members.
- Do not edit a merged migration. Add a new one.

## What to add next

| Work | Owner | How it attaches |
|---|---|---|
| Messages (PP-41) | 소희 | Table references `channels (channel_id)`. `require(..., READ)` before listing, `require(..., WRITE)` before sending. See `messageExample` in the tests, then replace it with the real test |
| DM participants (PP-50) | 지호 | Done. `dm_members` holds the participants and `dm_pairs` allows one `direct` channel per pair. See the [DM design](../features/dm/design.md) |
| Roles (PP-103) | 영민 | Use [ServerAccess](#pp-103) for management. Its `server_management_access` view combines custom assignments with ownership and administrator status. `server_member_roles` still holds only `admin` |
| Channel permissions (PP-104) | 영민 | `ChannelAccess` checks read and write. Only the owner can replace or reset rules. Resetting a private channel keeps it private. [Text and announcement settings](../api/rest.md#channel-permission-proposal) are disabled by default pending PP-105. Voice enforcement is pending |
| Private channels (PP-105) | 상철 | Done. See the [design](#pp-105). Any change that can take read access away must call `ChannelCalls.leaveHidden(serverId)` in the same transaction |
| Voice channels (PP-57) | 상철 | Until this exists, `participants` is 0 and `langs` is empty. Link the channel to its current room. A party room is deleted after it ends, so never use `room_id` as the channel's identity |

PP-104 needs PP-103, and PP-105 needs PP-104.

Sending an event to everyone in a channel needs a list of readers. Add that method to `ChannelAccess` instead of writing the rule again in the WebSocket code.

## Decisions and reasons

| Decision | Rejected | Reason |
|---|---|---|
| One member list per server | A list per channel | Joining, leaving and adding a channel each change one row or none |
| Give permissions to roles by default, and to a single user only as an exception (PP-104) | Naming every reader of each channel | Changing a person's role opens or closes every matching channel at once |
| Check permissions, not role names | Fixed role checks in code | Servers define their own levels, so a new level needs data, not code |
| Owner always has every permission | Owner checked only for announcements | A restricted channel would otherwise lock out its own owner |
| PP-32 left message, DM participant and role tables to their owners | Creating drafts of them here | Their owners decide the columns, and merged migrations cannot be edited |

The earlier proposal for a built-in moderator role was superseded by [PP-103](#pp-103). Servers start with an empty custom role list. The owner can create a moderator role if needed.

## Not decided

- `server.updated` after creating a category or a channel, or after someone joins. Nothing sends it yet, because only room sockets exist. 소희 owns the socket.
- Leaving or deleting a server. No leave API exists. The APIs that remove or ban a member still answer 501, so deleting a link does not remove the people who already joined. When bans work, `ServerService.admit` must refuse a banned user; invite links and public servers both pass through it. Removing a membership clears its role assignments and individual channel grants.

## Check

Docker must be running.

```powershell
cd backend
.\gradlew.bat test --tests "*ChannelAccessTests"
```

<a id="pp-57"></a>

## PP-57 서버와 채널 만들기, 왼쪽 메뉴

### 1. 설계 배경 및 목적

서버와 채널 테이블은 있지만 만들고 볼 방법이 없었다. 회원이 서버를 만들어 고르면 왼쪽 메뉴에 그 서버의 채널이 나타나고, 소유자가 카테고리와 채널을 더할 수 있게 한다. 메시지, 음성 입장, 공지 작성, 변경 알림, 초대, 수정·삭제는 이번에 제외한다.

### 2. 기존 구조와 문제점

`POST /servers` 등 다섯 API는 501이었다. 홈 메뉴의 `파티 모집`과 `텍스트 채널`은 실제 서버와 이어지지 않는 예시였고 `서버 만들기`는 저장되지 않았다. 테이블과 소유자 판정 뷰는 그대로 쓴다.

### 3. 검토한 대안 및 장단점

| 대안 | 기대 효과 | 비용·위험·한계 |
|---|---|---|
| 모든 서버에 같은 채널 세 개 | 만들기 창이 단순하다 | 친구끼리 쓰는 서버에 공지가 생기고 아직 지울 수 없다 |
| 템플릿 세 개 (선택) | 쓰임에 맞게 시작하고 빈 서버도 고를 수 있다 | 템플릿 구성을 코드로 관리한다 |
| 메뉴 맨 위 이름을 눌러 서버 전환. 시안 05.01 (선택) | 고른 서버의 채널만 보이고 다른 화면을 바꾸지 않는다 | 다른 서버는 눌러야 보인다 |
| 왼쪽 끝에 서버 줄 | Discord와 같아 익숙하다 | 서버가 한두 개면 비어 보이고 통화 화면 너비도 바꿔야 한다 |
| 홈 메뉴 안에서 펼치기 | 서버가 모두 보인다 | 다른 메뉴 아래로 밀려 창이 작으면 스크롤해야 보인다 |

### 4. 최종 결정과 선택 이유

- 템플릿은 `empty`, `friends`, `community`다. 서버, 소유자의 명단, 카테고리, 채널을 한 트랜잭션에서 만들어 일부만 남지 않는다.
- 카테고리와 채널은 소유자만 만든다. 기존 채널을 관리하는 권한과 구분한다. 화면은 `can_create_channel`로 버튼을 숨기고 서버는 요청마다 다시 확인한다.
- 멤버가 아닌 사람에게는 없는 서버와 같은 403을 준다. 서버가 있는지 알리지 않기 위해서다.
- 맨 위 이름을 누르면 홈과 내 서버가 나온다. 서버를 고르면 메뉴가 그 서버의 채널로 바뀌고 첫 글 채널이 열린다. 시안의 받은 알림, 서버 설정, 초대는 기능이 없어 넣지 않는다.
- 연결하지 않은 채널은 입력창 없이 준비 중이라고 알린다.
- 만든 뒤 응답만 끊기면 만들어졌는지 확인하지 못했다고 알리고 목록을 새로 받는다. 아직 지울 수 없어 다시 만들기 전에 목록을 보게 한다. 방 만들기와 같은 판정을 쓴다.
- 새 테이블이 없어 PR을 되돌리면 이전 화면으로 돌아간다. 만든 서버는 DB에 남지만 화면에 보이지 않는다.

### 5. 의사결정 변경 이력

| 날짜 | 이전 선택 → 새 선택 | 바꾼 이유와 근거 | 결정 주체 또는 제안 상태 |
|---|---|---|---|
| 2026-12-31 | 채널 세 개 자동 생성 → 템플릿 세 개 | 쓰임마다 필요한 채널이 다르다 | 상철 |
| 2026-12-31 | 상단 메뉴에서 서버 전환 → 메뉴 안에서 펼치기 | 서버가 숨지 않고 다른 화면에 영향이 없다 | 상철 |
| 2026-12-31 | 메뉴 안에서 펼치기 → 상단 메뉴에서 서버 전환 | 만들어서 써 본 뒤 시안대로 하기로 했다 | 상철 |
| 2026-12-31 | 없는 서버 404 → 403 | 서버가 있는지 알리지 않는다. 멤버 목록 API와 같다 | PP-57 구현 선택 |
| 2026-12-31 | 웹에서 받은 서버를 닉네임으로 구분 → 회원 ID로 구분 | 다른 회원이 같은 닉네임과 번호를 쓰면 앞 회원의 서버가 잠깐 보일 수 있다. `GET /me`가 이미 주는 `user_id`를 읽는다 | PP-57 구현 선택, AI 리뷰 지적 |
| 2026-12-31 | 채널과 카테고리 생성은 소유자만. 제안 → 확정 | PP-102, PP-103의 역할 규칙과 맞다. [PR 253](https://github.com/kf-jungle/pingpong/pull/253)에서 확인 | 영민 |
| 2026-12-31 | 응답이 끊기면 재시도 안내 → 목록 확인 안내 | 저장은 됐는데 다시 만들면 서버가 두 개 생긴다 | 영민 제안 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

| 상태 | 남은 질문 또는 보류한 대안 | 아직 정하지 못한 이유 또는 보류 사유 | 판단에 필요한 자료와 재검토 조건 |
|---|---|---|---|
| 미결정 | `server.updated`를 서버 멤버에게 보내는 방법 | 지금은 방 소켓만 있다 | 소희와 회원 소켓을 정할 때 |
| 보류 | 왼쪽 끝의 서버 줄 | 서버가 적으면 이점이 작다 | 한 사람이 여러 서버를 쓰기 시작할 때 |
| 보류 | 서버와 채널의 삭제, 순서 변경 | P1이며 메시지와 음성 방의 처리를 먼저 정해야 한다 | 메시지와 음성 채널을 연결한 뒤 |

### 7. 검증 결과 및 남은 한계

| 상태 | 검증할 동작과 환경 | 관찰 결과와 근거 또는 미검증 사유 | 남은 한계와 다음 검사 |
|---|---|---|---|
| 검증 완료 | 템플릿 순서, 권한, 잘못된 입력. [서버 시험](../../backend/src/test/java/com/pingpong/api/server/ServerServiceTests.java)과 실제 PostgreSQL | 모두 통과. `clock_timestamp()`를 기본값으로 바꾸면 순서 시험이 실패한다 | 없음 |
| 검증 완료 | 서버 만들기, 채널·카테고리 추가, 새로고침, 휴대폰 너비, 일반 멤버. 로컬 Chromium·Spring·PostgreSQL·Redis | 두 번 눌러도 서버는 하나만 생기고, 멤버에게는 추가 버튼이 없다 | 시험용 세션으로 로그인했다 |
| 검증 완료 | 회원 변경, 권한 상실, 저장 중 이동. [화면 시험](../../frontend/src/features/channel/servers.test.tsx) | 앞 회원의 서버와 볼 수 없게 된 채널을 숨긴다. 수정을 되돌리면 각 시험이 실패한다 | 두 탭에서 실제 계정을 바꾸는 것은 확인하지 않았다 |
| 미검증 | 배포 서버의 실제 Google 로그인 | 병합 전에는 확인할 수 없다 | 배포 후 확인한다. 만든 서버는 지울 수 없어 하나만 만든다 |

<a id="pp-102"></a>

## PP-102 기본 역할과 관리자 지정·회수

### 1. 설계 배경 및 목적

[멤버 관리](../features/permissions.md#safety)에서 소유자가 관리자를 지정·회수한다. 관리 권한을 회수한 뒤에는 같은 세션으로 다음 관리 요청을 보내도 거절해야 한다.

### 2. 기존 구조와 문제점

PP-32의 서버 명단에는 소유자와 일반 멤버만 구분된다. 문자 채널의 읽기·쓰기 권한으로 관리 권한을 대신하면 일반 멤버도 관리 기능에 접근할 수 있다.

### 3. 검토한 대안 및 장단점

| 대안 | 장점 | 한계 |
|---|---|---|
| 로그인 세션에 역할 저장 | 판정 때 조회를 줄인다 | 열린 세션마다 회수 사실을 전파해야 한다 |
| 명단에 관리자 여부 추가 | 저장이 간단하다 | 기존 명단을 변경하고 겸임을 도입할 때 다시 옮겨야 한다 |
| 별도 배정 테이블과 공용 뷰 | 탈퇴와 함께 배정을 삭제하고 매 요청 최신 상태를 읽는다 | 관리 요청마다 DB 조회가 필요하다 |

### 4. 최종 결정과 선택 이유

[마이그레이션](../../backend/src/main/resources/db/migration/V20261230_2215__server_member_roles.sql)은 서버·회원 복합 외래 키로 역할 배정을 명단에 연결한다. 소속과 소유자 판정은 `server_member_access` 뷰에서 공유한다. [지정·회수](../api/rest.md#member-admin)는 같은 트랜잭션에서 소유권과 대상 멤버를 잠근 뒤 실행한다. 실패하면 롤백하고 웹은 명단을 다시 조회한다. 배포를 되돌릴 때는 웹과 API를 이전 버전으로 복구하고 새 테이블과 뷰는 보존한다. 재배포 전 남아 있는 배정을 점검한다.

[ServerAccess](../../backend/src/main/java/com/pingpong/api/member/ServerAccess.java)의 `requireManageChannel(userId, channelId)`은 기존 채널의 서버를 조회한다. `requireManageMember(userId, serverId, targetId)`는 같은 서버의 대상까지 검사한다. 관리 API가 변경 직전에 호출해야 한다. 읽기·쓰기에는 계속 `ChannelAccess`를 사용한다.

### 5. 의사결정 변경 이력

| 날짜 | 변경과 이유 | 결정 주체 |
|---|---|---|
| 2026-12-30 | 관리자끼리 권한을 확대하지 못하도록 소유자에게만 관리자 지정·회수를 허용했다. 역할과 권한 판정이 달라져 T1이며 채널 담당과 관리 검사 호출 위치를 확인한다. | PP-102 구현 선택, 팀 확인 전 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

[PP-103](#pp-103)에서 기본 역할 표시를 유지하고 서버별 배정 목록을 추가했다. PP-104의 채널별 설정과 음성 권한은 이번 변경에 포함하지 않는다.

### 7. 검증 결과 및 남은 한계

2026-12-30 [서버 시험](../../backend/src/test/java/com/pingpong/api/member/ServerMemberTests.java)에서 자기 승격 차단, 반복 지정·회수, 탈퇴 시 배정 삭제와 회수 후 관리 거절을 확인했다. [웹과 서버 연동](../api-integration.md)은 테스트 세션과 로컬 Chromium·Spring·PostgreSQL·Redis로 확인했다. 실제 로그인과 서버 선택, 채널·멤버 관리 API에서의 공용 검사 호출, 배포 시험은 남아 있다.

<a id="pp-59"></a>

## PP-59 서버 초대 링크

### 1. 설계 배경 및 목적

서버를 만들어도 다른 사람이 들어올 방법이 없었다. 링크를 받은 회원이 서버를 확인하고 한 번에 가입하게 한다. 횟수 제한, 멤버 내보내기, 가입 알림은 이번에 제외한다.

### 2. 기존 구조와 문제점

- 초대 API 다섯 개는 501을 반환했고 초대를 저장할 테이블이 없었다.
- 명세는 멤버 누구나 초대하게 했고, 이슈는 소유자가 초대를 관리한다고 적어 서로 달랐다.

### 3. 검토한 대안 및 장단점

| 항목 | 대안 | 장점 | 단점 | 결과 |
|---|---|---|---|---|
| 초대하는 사람 | 멤버 누구나 | 친구가 친구를 바로 부른다 | 소유자가 모르는 사람이 들어온다 | 제외 |
| 초대하는 사람 | 소유자와 관리자만 | 규칙이 단순하다 | 초대만 맡길 사람도 관리자로 만들어야 한다 | 제외 |
| 초대하는 사람 | 멤버 관리 권한이 있는 역할도 포함 | 새 권한이 필요 없다 | 초대만 맡기거나 초대만 막을 수 없다 | 제외 |
| 초대하는 사람 | 역할에 초대하기 권한을 따로 둠 | 누가 부를지 소유자가 역할마다 정한다 | 역할 테이블과 화면에 권한이 하나 늘어난다 | 선택 |
| 링크 개수 | 여러 개 | 올린 곳마다 따로 끊는다 | 목록이 쌓이고 개수 제한이 필요하다 | 제외 |
| 링크 개수 | 한 사람당 서버마다 하나 | 무엇이 유효한지 헷갈리지 않는다 | 새로 만들면 앞 링크가 끝난다 | 선택 |
| 기간 | 만료 없음만 | 고를 것이 없다 | 퍼진 링크가 계속 열려 있다 | 제외 |
| 기간 | 1일, 7일, 만료 없음 | 퍼진 링크가 저절로 끝난다 | 고를 것이 하나 늘어난다 | 선택. 처음 값은 7일 |
| 횟수 제한 | 함께 넣기 | 인원을 정해 부른다 | 동시에 가입할 때의 계산과 화면이 늘어난다 | 다음으로 미룸 |

### 4. 최종 결정과 선택 이유

- 소유자와 관리자는 항상 초대할 수 있다. 다른 멤버는 초대하기(`create_invites`)가 켜진 역할을 맡았을 때 초대한다. 이미 만든 역할은 꺼진 채로 둔다. 판정은 `ServerAccess.canInvite` 한 곳에서 한다.
- 링크는 만든 사람이 지금도 초대할 수 있을 때만 동작한다. 권한을 회수하면 그 사람이 퍼뜨린 링크도 함께 멈춘다. 권한을 돌려주면 기간이 남은 링크도 다시 동작한다.
- 역할을 바꾸는 요청과 초대를 만들거나 가입하는 요청은 서버 행을 잠가 차례로 처리한다. 권한 회수가 끝난 뒤에 그 권한으로 가입이 저장되는 일을 막는다.
- 만든 사람과 소유자가 링크를 지운다. 다른 사람의 링크는 볼 수만 있다. 목록을 보면 링크를 퍼뜨릴 수 있으므로 초대할 수 있는 사람에게만 보여 준다.
- 끝난 링크를 남겨 만료(410)와 없는 링크(404)를 구분한다. 코드는 방 초대 링크처럼 무작위 UUID로 만든다.
- 링크 화면은 로그인하지 않아도 서버 이름과 인원을 보여 준다. 로그인한 뒤에는 같은 초대 화면으로 돌아온다. 게스트는 가입할 수 없다.

### 5. 의사결정 변경 이력

| 날짜 | 변경 | 이유 |
|---|---|---|
| 2026-12-31 | 초대하는 사람을 멤버 누구나에서 소유자와 관리자로 변경 | 서버 소유자가 초대할 사람의 범위를 정하게 한다 |
| 2026-12-31 | PP-103의 역할에 초대하기 권한을 추가 | 관리자로 만들지 않고도 초대를 맡길 수 있게 한다. PP-103이 먼저 합쳐져 이번에 넣었다 |
| 2026-12-31 | 만료 없음만 두던 명세에 1일과 7일을 추가 | 퍼진 링크가 저절로 끝나게 한다 |
| 2027-01-02 | 초대하는 사람의 기본값을 멤버 누구나로 바꾸고 소유자가 끄게 함 ([PP-107](#pp-107)) | 친구끼리 쓰는 서버에서 역할을 만들지 않아도 서로 부를 수 있게 한다 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

| 항목 | 보류한 이유 | 다시 볼 때 |
|---|---|---|
| 사용 횟수 제한 | 기간과 만드는 사람을 이미 제한했다 | 사용자가 요청할 때 |
| 가입을 멤버에게 알리는 `server.updated` | 서버 멤버에게 보내는 소켓이 없다 | 소희와 회원 소켓을 정할 때 |
| 멤버 내보내기와 차단 | [PP-120](../features/server-moderation/design.md)에서 가입 제한을 적용하고 가입 규칙과 함께 확인했다 | 통화 종료를 연동할 때 |

### 7. 검증 결과 및 남은 한계

2026-12-31 [서버 시험](../../backend/src/test/java/com/pingpong/api/server/ServerInviteTests.java)에서 권한, 역할의 초대하기 켜고 끄기, 기간, 동시에 만들기, 권한 회수와 겹친 가입, 반복 가입, 삭제, 만든 사람의 권한 회수를 실제 PostgreSQL로 확인했다. 로컬 Chromium·Spring·PostgreSQL·Redis에서는 두 회원으로 역할에 초대하기 켜기, 링크 만들기, 로그인 뒤 돌아오기, 가입, 다시 가입, 지운 링크의 만료 안내를 확인했다. 배포 서버와 실제 Google 로그인은 확인하지 않았다.

<a id="pp-106"></a>

## PP-106 공개 서버와 공식 표시

### 1. 설계 배경 및 목적

서버에는 초대 링크로만 들어갈 수 있었다. 소유자가 서버를 공개하면 로그인한 회원이 이름과 게임으로 찾아 초대 없이 가입하게 한다. 게임사가 운영하는 서버는 공식 표시로 구분한다. 서버 나가기와 내보내기, 가입 규칙과 환영 문구(PP-107), 운영자용 관리 화면은 이번에 제외한다.

### 2. 기존 구조와 문제점

수정, 검색, 가입 API는 501이었다. 서버에는 이름과 소유자만 저장했고 기업 회원을 구분할 값이 없었다. `게임별 서버 찾기`는 홈과 같은 게임 카드를 보여 주었고 `서버 설정 및 규칙`은 저장되지 않는 입력칸이었다.

### 3. 검토한 대안 및 장단점

| 항목 | 대안 | 장점 | 단점 | 결과 |
|---|---|---|---|---|
| 서버 나가기 | 함께 만들기 | 잘못 들어간 사람이 바로 나간다 | 통화와 알림 정리를 PP-120의 내보내기와 두 번 만든다 | 제외 |
| 서버 나가기 | PP-120에서 내보내기와 함께 만들기 | 같은 정리를 한 번에 만든다 | 그때까지 나가거나 내보낼 수 없다 | 선택. 공개할 때와 가입할 때 알린다 |
| 보여 줄 언어 | 소유자가 고르기 | 운영 의도를 담는다 | 실제 멤버와 어긋날 수 있다 | 제외 |
| 보여 줄 언어 | 멤버의 말하기 언어를 많은 순서로 | 따로 관리하지 않는다 | 언어를 정하지 않은 멤버는 빠진다 | 선택. 기획서와 같다 |
| 공식 표시 | 서버마다 값을 저장 | 조회가 단순하다 | 계정 종류나 공개 범위가 바뀔 때 따로 고쳐야 한다 | 제외 |
| 공식 표시 | 조회할 때 소유자의 계정 종류로 계산 | 어긋날 값이 없고 요청으로 바꿀 길이 없다 | 검색할 때 `users`를 함께 읽는다 | 선택 |

### 4. 최종 결정과 선택 이유

- 초대 링크와 공개 서버 가입은 `ServerService.admit`으로 멤버를 넣는다. 공개 여부 또는 초대를 먼저 확인하고 서버 행의 공유 잠금을 얻은 뒤 공통 가입 경로에서 차단 상태를 확인한다.
- 가입은 서버 행을 잠그고 공개 범위를 읽는다. 비공개로 바꾸는 중에 온 가입은 기다렸다가 거절된다.
- 비공개 서버는 없는 서버와 똑같이 404로 답한다. 서버가 있는지 알리지 않기 위해서다.
- 공개 범위를 바꿔도 멤버는 그대로다. 공개 서버의 멤버는 초대로 들어온 멤버와 같은 권한을 가지며 지난 대화도 읽는다.
- 수정 요청에 `official`이나 `account_type`이 있으면 무시하지 않고 거절한다.
- 가입 요청에는 확인 창을 연 회원의 ID(`expected_user_id`)를 넣는다. 다른 탭에서 계정이 바뀌면 서버가 403으로 거절한다.
- 응답만 끊기면 저장이나 가입이 됐는지 알 수 없다. 설정 화면은 지금 값을 다시 받을 때까지 고치지 못하게 한다. 이미 공개된 서버를 비공개로 보여 주면 되돌리는 요청도 보내지 못하기 때문이다. 다시 받은 뒤에는 지금의 공개 여부를 보여 주고 바꾸려면 다시 고르게 한다. 고른 값을 남겨 두면 그사이 다른 창에서 비공개로 되돌린 서버를 이름만 저장해도 다시 공개한다. 누구나 초대(`members_can_invite`)도 같다. 가입은 내 서버와 알림 설정을 다시 받는다.
- 게임사 계정인지 확인한 운영자가 DB에서 직접 바꾼다. 되돌릴 때는 `personal`로 바꾼다. 다음 검색부터 바로 반영된다.

```sql
UPDATE users SET account_type = 'business' WHERE email = '확인한 계정의 이메일';
```

- 배포를 되돌리면 이전 버전은 새 열을 읽지 않아 모든 서버가 초대로만 열린다. 이미 가입한 멤버는 남는다.

### 5. 의사결정 변경 이력

| 날짜 | 변경 | 이유 | 결정 주체 |
|---|---|---|---|
| 2027-01-02 | 서버 나가기는 PP-120으로 미룬다 | 내보내기와 뒷정리가 같다 | 상철 |
| 2027-01-02 | 공개 서버를 목록 대신 시안의 카드와 게임별 탭으로 보여 준다 | 서버를 고르기에 더 알맞고 공개 파티 찾기와 구분된다 | 소희 제안, 상철 확인 |
| 2027-01-02 | 시안과 달리 참여 중인 서버를 따로 모으지 않고 버튼만 `열기`로 바꾼다 | 새 서버를 찾는 화면이고, 내 서버는 서버 전환 메뉴에 모두 나온다 | 상철 |
| 2027-01-02 | 가입 요청을 본문 없음에서 `expected_user_id` 필수로 바꾼다 | 다른 탭에서 바뀐 계정으로 가입할 수 있었다 | 영민 리뷰 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

[PP-120 서버 제재](../features/server-moderation/design.md)는 서버 나가기와 내보내기, 가입 차단을 연결한다. 이미 연결된 통화 종료는 별도 연동이 필요하다.

| 상태 | 항목 | 보류한 이유 | 다시 볼 때 |
|---|---|---|---|
| 보류 | 서버를 만들 때 바로 공개하기 | 만든 뒤 설정에서 바꿀 수 있다 | 사용자가 요청할 때 |
| 보류 | 카드의 접속 인원과 음성방 수 | 검색 API에 없어 멤버 수를 보여 준다 | 접속 상태(PP-52)가 병합될 때 |
| 보류 | 50개를 넘는 검색 결과의 다음 쪽 | 이름과 게임으로 좁힐 수 있다 | 공개 서버가 50개에 가까워질 때 |

### 7. 검증 결과 및 남은 한계

2027-01-02 [서버 시험](../../backend/src/test/java/com/pingpong/api/server/PublicServerTests.java)에서 소유자만 수정, 받지 않는 값 거절, 비공개 서버의 검색 제외와 가입 거절, 공식 표시의 조건과 순서, 50개 제한, 비공개 전환과 겹친 가입을 실제 PostgreSQL로 확인했다. 가입할 때 서버 행을 잠그지 않으면 겹친 가입 시험만 실패한다.

로컬 Chromium·Spring·PostgreSQL·Redis에서는 시험용 회원 세 명으로 공개 전환, 이름·게임·공식 여부로 찾기, 가입 뒤 지난 대화 보기, 목록을 보는 사이 비공개가 된 서버의 가입 거절, 소유자가 아닌 멤버의 설정 화면, 너비 375px을 확인했다. 공식 표시는 DB에서 계정을 `business`로 바꾼 뒤에만 나왔다.

[화면 시험](../../frontend/src/features/channel/publicServers.test.tsx)은 다른 창에서 비공개로 바꾼 서버를 이 창에서 저장할 때 다시 공개하지 않는 것을 확인한다. 골랐다가 되돌린 경우와 저장된 뒤 응답만 끊긴 경우를 모두 재현한 뒤 고쳤다. 응답과 다시 받기가 모두 실패한 경우, 저장하는 동안 다시 받기가 실패한 경우, 가입한 뒤 응답만 끊긴 경우, 다른 탭에서 계정이 바뀐 경우도 확인한다. 배포 서버와 실제 Google 로그인은 확인하지 않았다.

<a id="pp-107"></a>

## PP-107 서버 복사와 가입 안내

### 1. 설계 배경 및 목적

새 서버를 만들 때 쓰던 서버의 구성을 그대로 가져오고, 들어오는 사람에게 규칙을 먼저 보여 주고 환영 글을 올린다. 친구끼리 쓰는 서버에서는 역할을 만들지 않아도 서로 초대한다. 서버 나가기와 내보내기, 차단은 PP-120에서 한다.

### 2. 기존 구조와 문제점

서버 복사와 가입 안내 API는 501이었다. 초대 링크나 공개 서버 찾기로 들어오면 아무 안내 없이 채널이 열렸다. 초대는 소유자와 관리자, 초대하기를 켠 역할만 할 수 있어 일반 멤버는 친구를 부르지 못했다.

### 3. 검토한 대안 및 장단점

| 항목 | 대안 | 장점 | 단점 | 결과 |
|---|---|---|---|---|
| 비공개 채널 복사 | 공개 채널로 복사 | 새 멤버가 바로 쓴다 | 감추던 채널이 모두에게 열린다 | 제외 |
| 비공개 채널 복사 | 소유자만 읽는 비공개 채널로 복사 | 실수로 열리지 않는다 | 볼 사람을 다시 정해야 한다 | 선택. 역할을 복사하지 않아 허용할 대상도 없다 |
| 규칙 동의 | 읽기만 하기 | 누를 것이 적다 | 읽었는지 알 수 없다 | 제외 |
| 규칙 동의 | 체크하고 번호와 시각을 저장 | 어느 규칙에 동의했는지 남는다 | 가입 요청에 번호가 필요하다 | 선택 |
| 바뀐 규칙 | 기존 멤버에게 다시 동의받기 | 모두 새 규칙에 동의한다 | 대화하던 사람을 막는다 | 제외 |
| 바뀐 규칙 | 읽을 때까지 빨간 점 | 대화를 막지 않는다 | 읽지 않고 둘 수 있다 | 선택 |
| 환영 문구 | 들어온 사람에게만 창으로 보이기 | 채팅이 늘지 않는다 | 다른 멤버는 누가 왔는지 모른다 | 제외 |
| 환영 문구 | 고른 채널에 메시지로 저장 | 모두가 보고 인사한다 | 메시지 종류가 늘어난다 | 선택. 채널을 고르지 않으면 올리지 않는다 |
| 초대 기본값 | 지금처럼 역할에만 허용 | 소유자가 범위를 정한다 | 작은 서버에도 역할이 필요하다 | 제외 |
| 초대 기본값 | 멤버 누구나, 소유자가 끄기 | 바로 친구를 부른다 | 기존 서버의 범위도 넓어진다 | 선택 |

### 4. 최종 결정과 선택 이유

- `ServerService.copy`는 소유자만 부른다. 카테고리와 채널, 비공개 여부만 새 행으로 만든다. 새 서버는 비공개이고 가입 안내가 없다. 복사한 비공개 채널도 [PP-105](#pp-105)의 목록에서 가려진다.
- 규칙을 쓰거나 고칠 때마다 `rules_version`이 오른다. `server_members`에 동의한 번호와 시각(`agreed_rules_version`, `agreed_rules_at`)과 읽은 번호(`seen_rules_version`)를 남긴다. 기존 멤버가 읽은 것은 동의로 저장하지 않는다.
- 동의는 `ServerService.admit`에서 검사한다. 초대 링크와 공개 서버 가입이 모두 지난다. 부르는 쪽이 서버 행을 잠가 확인하는 사이 규칙이 바뀌지 않는다. 읽는 동안 규칙이 바뀌었으면 409로 거절하고 웹이 새 규칙을 보여 준다.
- 초대 링크로 가입할 때도 화면을 연 회원(`expected_user_id`)을 보낸다. 다른 탭에서 계정이 바뀌면 규칙을 읽지 않은 회원의 동의가 남기 때문이다. 이미 배포한 웹은 본문 없이 보내므로 본문이 없으면 규칙이 없는 서버에만 가입시킨다.
- 규칙과 환영 글은 소유자와 관리자가 고친다. 저장하기 전에 서버 행을 잠그고 권한을 확인해, 관리자에서 내려오는 중에 온 저장은 거절한다. 서버 복사와 초대 범위는 소유자만 정한다.
- 바꾼 값만 저장한다. 두 사람이 규칙을 함께 고치면 나중에 저장한 글이 남고, 먼저 저장한 사람에게 빨간 점이 보인다.
- `admit`은 새 멤버를 넣었을 때만 `MemberJoined`를 알리고 [`WelcomeMessages`](../../backend/src/main/java/com/pingpong/api/chat/WelcomeMessages.java)가 같은 트랜잭션에서 메시지를 저장한다. 가입이 취소되면 환영 글도 남지 않는다. 서버 코드는 채팅 코드를 부르지 않는다.
- 환영 글은 대화가 아니므로 멘션 이벤트와 웹 알림을 보내지 않는다.
- 초대 범위는 `servers.members_can_invite`에 두고 `server_management_access.create_invites`에 합친다. `ServerAccess.canInvite`를 부르는 곳은 그대로다. 끄면 역할이 없는 멤버의 링크가 멈추고, 다시 켜면 기간이 남은 링크가 살아난다.
- 서버 목록과 인원은 `server_member_access`로 센다. PP-120이 이 뷰에서 차단된 사람을 빼면 함께 빠진다. `admit`은 멤버 행이 있는데 이 뷰에 없는 사람을 `SERVER_BANNED`로 거절한다. 강퇴된 사람은 멤버 행이 없어 바로 다시 가입할 수 있다.
- 배포할 때 열려 있던 탭은 `MEMBER_JOINED`가 있는 채널을 읽지 못하므로 새로 고쳐야 한다. 이전 버전으로 되돌리면 웹이 같은 문제를 겪고, 이전 서버는 규칙에 동의받지 않고 가입시킨다. 되돌리기 전에 환영 채널과 규칙을 비운다.

### 5. 의사결정 변경 이력

| 날짜 | 변경 | 이유 | 결정 주체 |
|---|---|---|---|
| 2027-01-02 | 바뀐 규칙은 다시 묻지 않고 빨간 점으로 알린다 | 대화하던 멤버를 막지 않는다 | 상철 |
| 2027-01-02 | 환영 문구를 관리자가 고른 채팅 채널에 올린다 | 멤버가 함께 보고 인사한다 | 상철. 메시지 종류는 소희가 동의 |
| 2027-01-02 | 차단된 사람의 가입을 `SERVER_BANNED`로 거절하고, 강퇴된 사람의 재가입은 막지 않는다 | 재가입까지 막을 때는 차단을 쓴다 | 상철, 영민 |
| 2027-01-02 | 멤버 누구나 초대하는 것을 기본으로 하고 기존 서버에도 적용한다 | 역할을 만들지 않아도 친구를 부른다 | 상철. 기본 허용은 영민과 합의 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

| 상태 | 항목 | 보류한 이유 | 다시 볼 때 |
|---|---|---|---|
| 해결 | 실제로 차단한 사람으로 확인 | PP-120이 차단을 저장하고 `server_member_access`에서 뺀다 | [PP-120 시험](../features/server-moderation/design.md)에서 확인 |
| 보류 | 환영 글의 언어 | 메시지의 `lang`은 들어온 사람의 언어라 문구의 언어와 다를 수 있다 | 환영 글도 번역할 때 |

### 7. 검증 결과 및 남은 한계

2027-01-02 서버 시험([규칙과 환영 글](../../backend/src/test/java/com/pingpong/api/server/ServerOnboardingTests.java), [복사](../../backend/src/test/java/com/pingpong/api/server/ServerServiceTests.java), [초대](../../backend/src/test/java/com/pingpong/api/server/ServerInviteTests.java), [실시간 전달](../../backend/src/test/java/com/pingpong/api/chat/MessageTests.java))에서 비공개 채널이 허용 대상 없이 비공개로 복사되는 것, 두 가입 길의 동의 검사와 명단에서 빠진 사람의 거절, 관리자에서 내려오는 중에 온 저장의 거절, 처음 가입할 때만 환영 글 저장, 초대를 끄고 켤 때 링크의 상태를 실제 PostgreSQL로 확인했다.

로컬 Edge·Spring·PostgreSQL·Redis에서는 시험용 회원으로 복사한 서버의 구성, 동의하지 않으면 눌리지 않는 가입 단추, 읽는 사이 바뀐 규칙, 빨간 점이 생기고 사라지는 것, 채팅을 보던 멤버에게 환영 글이 바로 뜨는 것, 초대를 끈 뒤 만료 안내, 복사한 비공개 채널을 새 멤버가 읽지 못하는 것(403), 너비 375px을 확인했다. 차단을 저장하는 곳이 없어 `server_member_access`에서 한 사람을 빼는 것으로 흉내 냈다. 실제 차단과 배포 서버, 실제 Google 로그인은 확인하지 않았다.

<a id="pp-105"></a>

## PP-105 비공개 채널과 채널 이름 변경·삭제

### 1. 설계 배경 및 목적

운영진만 쓰는 채널을 다른 멤버에게 보이지 않게 하고, 채널을 관리하는 사람이 이름을 바꾸거나 지울 수 있게 한다. 음성 채널도 비공개로 만들 수 있어야 한다. 음성 접속·발언 권한을 따로 나누는 일, 포럼과 스테이지(PP-108), 채널 순서 바꾸기는 이번에 제외한다.

### 2. 기존 구조와 문제점

글을 읽고 쓰는 요청과 실시간 알림은 [ChannelAccess](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java)에 물었지만 두 곳이 묻지 않았다. 서버 상세는 모든 멤버에게 채널 전체와 통화 명단, 모집 글을 보냈고, 음성 채널 입장은 서버 멤버인지만 확인했다. 이름 변경과 삭제 API는 501이었다.

### 3. 검토한 대안 및 장단점

| 항목 | 대안 | 장점 | 단점 | 결과 |
|---|---|---|---|---|
| 비공개 음성 채널 | 글·공지만 먼저 | 작업이 작다 | 가장 숨기고 싶은 통화가 남는다 | 제외 |
| 비공개 음성 채널 | 읽을 수 있으면 들어갈 수 있게 | 권한을 하나만 정하면 된다 | 보기만 하고 못 들어가는 채널은 만들 수 없다 | 선택 |
| 통화 중에 권한을 잃은 사람 | 몇 초마다 훑어 내보내기 | 부르는 곳을 빠뜨려도 결국 나간다 | 바뀐 것이 없어도 계속 조회하고 그동안 듣는다 | 제외 |
| 통화 중에 권한을 잃은 사람 | 권한을 바꾸는 곳에서 바로 내보내기 | 즉시 나가고 평소에는 하는 일이 없다 | 권한을 바꾸는 곳마다 불러야 한다 | 선택 |
| 통화 중인 채널 삭제 | 막기 | 통화가 갑자기 끊기지 않는다 | 한 명만 남아 있어도 지울 수 없다 | 제외 |
| 통화 중인 채널 삭제 | 지우면서 통화 끝내기 | 바로 지울 수 있다 | 통화가 끊긴다 | 선택. 확인 창에서 몇 명인지 먼저 알린다 |

### 4. 최종 결정과 선택 이유

- 서버 상세는 `readableChannels`를 한 번 불러 읽을 수 있는 채널만 남긴다. 채널이 모두 가려진 카테고리는 이름도 뺀다. 카테고리 이름만으로 숨긴 채널을 짐작할 수 있기 때문이다.
- 음성 채널 입장은 서버 행과 채널 행을 잠근 뒤 읽기 권한을 확인한다. 권한을 바꾸는 요청도 같은 서버 행을 잠그므로, 회수하는 중에 들어온 요청은 기다렸다가 거절된다.
- 권한을 잃은 사람은 [ChannelCalls](../../backend/src/main/java/com/pingpong/api/room/ChannelCalls.java)의 `leaveHidden`이 내보낸다. 채널 권한 저장, 역할 배정과 회수, 역할 삭제에서 부른다. 권한 변경과 같은 트랜잭션이라 한쪽만 저장되지 않고, 통화 연결은 커밋한 뒤에 끊는다. 방장의 내보내기와 달리 벌이 아니므로 권한을 돌려받으면 같은 통화에 다시 들어온다.
- 여러 명을 함께 내보낼 때는 방장이 마지막이다. 방장이 먼저 나가면 곧 나갈 사람이 방장이 되고, 그 사람의 화면이 방을 다시 조회하다가 나간 이유 대신 입장 만료를 보여 줄 수 있다.
- 이름 변경과 삭제는 채널 관리 권한과 읽기 권한이 모두 있어야 한다. 볼 수 없는 채널을 ID만으로 지우지 못하게 한다.
- 삭제는 채널 이름을 그대로 써야 보낼 수 있다. 글은 되살릴 수 없다.
- 삭제는 서버 행을 처음부터 쓰기 잠금으로 잡는다. [환영 채널](#pp-107)을 지우면 서버 행도 함께 바뀌므로, 읽기 잠금으로 시작하면 그 채널에 환영 글을 쓰려는 가입과 서로 기다리다 한쪽이 실패한다.
- 볼 수 없는 채널은 관리자도 환영 채널로 고를 수 없고, 없는 채널과 같은 404를 받는다.
- 통화가 끝난 사람은 여전히 서버의 멤버이므로 보던 서버에 두고 채널 자리에 이유를 보여 준다.
- DB 테이블은 바꾸지 않는다. 배포를 되돌리면 이전 버전은 비공개 채널도 목록에 보여 준다. 되돌리기 전에 비공개 채널이 있는지 확인한다.

### 5. 의사결정 변경 이력

| 날짜 | 변경 | 이유 | 결정 주체 |
|---|---|---|---|
| 2027-01-02 | 비공개 음성 채널을 이번에 넣는다 | 글 채널만 숨기면 운영진 통화가 그대로 보인다 | 상철 |
| 2027-01-02 | 몇 초마다 훑는 대신 권한을 바꾸는 곳에서 정리 함수를 부른다 | 평소의 부하가 없고 바로 나간다 | 상철 |
| 2027-01-02 | 통화 중인 채널도 지울 수 있고, 지우기 전에 이름을 쓰게 한다 | 비어 있을 때까지 기다리지 않게 하고 실수를 막는다 | 상철 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

| 상태 | 항목 | 보류한 이유 | 다시 볼 때 |
|---|---|---|---|
| 보류 | 보이지만 들어갈 수 없는 음성 채널 | 접속·발언 권한을 따로 정해야 한다 | 접속·발언 설정을 열 때 |
| 보류 | 지운 채널 되살리기 | 글을 얼마나 보관할지 정하지 않았다 | 사용자가 요청할 때 |
| 보류 | 멤버를 내보내거나 차단할 때 통화에서도 내보내기 | [PP-120](../features/server-moderation/design.md)이 먼저 합쳐져 아직 `leaveHidden`을 부르지 않는다. 멤버를 지우거나 차단한 뒤 부르면 통화에서 나가는 것은 시험했다 | 내보내기, 차단, 서버 나가기에서 `leaveHidden`을 부를 때 |

### 7. 검증 결과 및 남은 한계

2027-01-02 [서버 시험](../../backend/src/test/java/com/pingpong/api/server/PrivateChannelTests.java)에서 가려진 멤버의 응답에 채널·카테고리 이름이 없는 것, 입장 거절과 없는 채널과 같은 오류, 권한을 잃은 사람만 나가고 다시 들어오는 것, 저장에 실패하면 통화도 그대로인 것, 회수와 겹친 입장의 거절, 환영 채널 삭제와 겹친 가입, 이름 변경과 삭제의 권한, 함께 지워지는 데이터를 실제 PostgreSQL과 Redis로 확인했다.

실제 API로 역할 회수, 역할 삭제, 채널 권한 저장과 초기화를 해서 못 보게 된 사람만 나가는 것, 다른 길로 아직 볼 수 있는 사람은 남는 것도 확인했다.

같은 날 로컬 Chrome·Spring·PostgreSQL·Redis·LiveKit에서 시험용 회원 세 명으로 [연동 시험](../../frontend/integration/private-channels.mjs)을 했다. 가려진 멤버의 목록과 직접 연 주소, 이름 변경이 다른 멤버의 열린 목록에 반영되는 것, 두 명이 통화 중인 채널을 지우면 두 명 모두 이유를 보고 통화 연결이 닫히는 것, 휴대폰 너비(375px)의 메뉴와 삭제 창, 창을 닫은 뒤의 키보드 초점을 확인했다. 삭제 요청이 나간 뒤 두 명의 통화 연결이 닫힐 때까지 열한 번 재서 69~237ms였다. 권한 화면에서 저장 요청이 나간 뒤 권한을 잃은 회원의 통화 연결이 닫힐 때까지는 열한 번 재서 92~203ms였고, 권한을 돌려주면 다시 들어왔다. 보고 있던 글 채널은 서버 목록을 5초마다 다시 받을 때 사라진다. 여덟 번 재서 5.0~5.4초였고, 글을 읽는 요청은 403이었다. 배포 서버에서는 확인하지 않았다.

채널 메뉴, 이름 바꾸기와 삭제 창, 통화가 끝난 이유, 음성 채널 권한 화면의 글자는 [PP-61](../features/PP-61.md)의 사전에 영어·일본어·중국어 간체를 넣었다. 메뉴와 두 창에 한국어가 남지 않는 것을 세 언어의 [웹 시험](../../frontend/src/features/channel/servers.test.tsx)으로 확인했다. 번역은 AI가 썼고 세 언어의 실제 화면 모양은 보지 않았다.

<a id="pp-103"></a>

## 서버별 역할과 겸임 (PP-103)

### 1. 설계 배경 및 목적

서버 소유자가 운영진과 개발자처럼 이름과 색상이 다른 역할을 만들고 한 멤버에게 여러 역할을 부여한다. 역할 순서를 바꾸거나 배정을 회수하거나 역할 자체를 삭제한 뒤 다음 관리 요청에서 바뀐 권한을 확인한다.

### 2. 기존 구조와 문제점

PP-102의 `server_member_roles`는 `admin`만 저장한다. 명단의 `role`도 소유자·관리자·일반 멤버 중 한 값이어야 기존 웹이 읽을 수 있다.

### 3. 검토한 대안 및 장단점

| 대안 | 장점 | 한계 |
|---|---|---|
| 기존 배정 제약을 풀고 모든 역할을 한 테이블에 저장 | 배정 조회가 단순하다 | 관리자처럼 별도 역할 정의가 없는 값과 서버별 역할의 참조 조건이 다르다 |
| 서버별 역할과 배정을 별도로 저장 | 기존 관리자를 유지하고 다른 서버의 역할 배정을 DB에서 거절한다 | 명단과 권한 조회에 배정 정보를 결합해야 한다 |

### 4. 최종 결정과 선택 이유

[새 테이블](../../backend/src/main/resources/db/migration/V20261231_1403__server_custom_roles.sql)의 배정은 서버와 멤버, 서버와 역할을 각각 복합 외래 키로 참조한다. 탈퇴나 역할 삭제 시 해당 배정만 함께 지운다. 이전 버전으로 복구할 때는 웹과 API를 함께 되돌리고 테이블을 보존한다. 이전 API는 추가 역할을 사용하지 않으므로 재배포 전 남은 배정을 확인한다.

`server_management_access`는 멤버마다 권한을 각각 `BOOL_OR`로 합산한다. 최상위 역할만 적용하면 다른 역할로 받은 권한을 잃는다. 순위는 관리 대상과 비교할 때만 사용한다. 예를 들어 두 역할 중 하나에만 멤버 관리가 있어도 상대보다 높은 역할을 하나라도 가지고 있다면 그 상대를 관리할 수 있다. 동급이면 거절한다.

변경 요청은 같은 서버의 행을 잠근 뒤 소유자를 확인한다. 순서를 옮길 때는 이동 구간만 한꺼번에 갱신한다. 같은 서버에서 동시 편집을 직렬화하는 비용이 있지만 순위 중복과 배정 도중 삭제를 막는다. [웹](../../frontend/src/features/moderation/ServerRoles.tsx)은 응답이 유실되어도 쓰기를 반복하지 않고 명단과 역할 목록을 다시 조회한다. 편집할 때는 변경한 필드만 전송해 다른 화면에서 회수한 권한을 이름 변경으로 되살리지 않는다.

### 5. 의사결정 변경 이력

| 날짜 | 결정과 이유 | 결정 주체 |
|---|---|---|
| 2026-12-31 | 겸임한 역할의 권한을 합산하고, 별도 채널 기능은 제외한다. | PP-103 담당자 |
| 2026-12-31 | PP-102의 두 관리 검사에만 적용하고 역할 편집·배정은 소유자에게 한정한다. 관리 권한을 위임받아도 상위 역할을 부여할 수 없게 한다. | 구현 선택, T1 확인 대상 |
| 2026-12-31 | [PP-57](#pp-57) 반영 후에도 카테고리·채널 생성은 서버 소유자만 할 수 있다. 겸임으로 얻은 채널 관리 권한은 기존 채널에만 적용한다. | PP-57의 생성 권한 결정 유지 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

채널별 예외, 음성 접속·발언은 PP-104에서 별도로 정한다. 초대 권한은 [PP-59](#pp-59)에서 역할에 추가했다. 기존 채널 편집·삭제와 비공개 채널 접근은 PP-105 연동 때 담당자와 확인한다. 기존 [문자 채널 접근 검사](../features/chat.md#server)는 유지한다.

### 7. 검증 결과 및 남은 한계

[서버 시험](../../backend/src/test/java/com/pingpong/api/member/ServerMemberTests.java)에서 순위 역전 후 관리 거절, 겸임 합산, 배정 회수·역할 삭제 직후 재판정, 탈퇴 후 재가입을 확인했다. [웹 시험](../../frontend/src/features/moderation/ServerRoles.test.tsx)은 모의 응답으로 저장·재조회와 오류 복구를 확인한다. 12월 31일 로컬 Chromium에서 테스트 회원으로 Spring MVC와 PostgreSQL을 연결해 생성·순위 변경·겸임·회수·삭제 및 소유자 변경 후 403과 목록 갱신을 확인했다. 이전 화면에서 이름을 저장하면 다른 화면에서 회수한 권한까지 복원되던 현상을 재현했다. 변경 필드만 보낸 뒤 같은 시험에서 권한이 회수된 채 유지됐다. 동시 순서 변경, 삭제와 배정의 동시 요청, 생성 응답 유실 뒤 단일 생성도 확인했다. 로그인과 현재 방 조회는 모의 응답을 사용했다. 실제 채널 관리 API 호출 및 배포 검증은 남아 있다.

2026-12-31 PP-57 통합 후 로컬 Spring MVC·PostgreSQL에서 채널 관리 역할만 가진 멤버가 기존 채널 관리 검사를 통과해도 서버 상세의 `can_create_channel`은 `false`이고 카테고리와 채널 생성은 모두 403으로 거절됨을 확인했다. 웹 빌드에서 역할 시험용 회원 응답에 필수 `userId`가 빠져 실패했고, 회원 예시와 맞춘 뒤 빌드가 통과했다. 멤버 목록 시험에서 버튼 조회가 한 번 시간 초과됐으나 추가 수정 없이 관련 시험과 전체 웹 재시험이 통과했다.
