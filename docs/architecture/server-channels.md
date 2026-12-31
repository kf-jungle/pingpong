# Server channels: design for AI agents

Read this before writing code that touches servers, channels, channel messages, DMs, roles or channel permissions. The short Korean version for people is [상시 서버와 채널](../features/chat.md#server). If this page and the code differ, trust the code and fix this page in the same PR.

- Owner: 상철 (`Shirokuma0704`). Issue: PP-32.
- Schema: [`V20261229_1710__create_server_channels.sql`](../../backend/src/main/resources/db/migration/V20261229_1710__create_server_channels.sql)
- Access check: [`ChannelAccess`](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java)
- Create and read servers, categories and channels (PP-57): [`ServerService`](../../backend/src/main/java/com/pingpong/api/server/ServerService.java), tests in [`ServerServiceTests`](../../backend/src/test/java/com/pingpong/api/server/ServerServiceTests.java)
- Web menu: [`ServerTree`](../../frontend/src/features/channel/ServerTree.tsx)
- Working example and tests: [`ChannelAccessTests`](../../backend/src/test/java/com/pingpong/api/server/ChannelAccessTests.java)

## Model

| Table | One row is | Notes |
|---|---|---|
| `servers` | a server | `owner_user_id` is the only place that says who owns it |
| `server_members` | one member of one server | includes the owner. No channel column |
| `server_member_roles` | one assigned role for one server member | [PP-102](#pp-102) supports only `admin`. Ownership stays in `servers` |
| `channel_categories` | a heading that groups channels | belongs to one server |
| `channels` | a server channel or a DM | `type`: `text`, `voice`, `announcement`, `direct`, `group` |

- A DM is a `channels` row with `server_id` null and `type` `direct` or `group`. Messages therefore reference `channel_id` only and never need to know which kind it is.
- The database generates the IDs (`s_`, `cat_`, `c_`). Read them with `RETURNING`.
- Create a server and its owner's member row in one transaction. A deferred foreign key rejects the commit if the owner is not in `server_members`, and also if someone removes the owner from it.
- Categories and channels are listed by `created_at`. Insert them with `clock_timestamp()`. The column default is the start of the transaction, so everything a template creates would share one time and come back in random order.
- [`ServerTemplate`](../../backend/src/main/java/com/pingpong/api/server/ServerTemplate.java) holds the starting channels. It is read once, when the server is created, and is not stored.

## Access rule

Call `ChannelAccess.require(userId, channelId, permission)` before the action. It throws `FORBIDDEN`. Use `can(...)` when you need a boolean. Order of checks:

1. No such channel, a DM, or a user who is not a member of the server: deny. The answer is the same in each case, so it does not reveal whether the channel exists.
2. Server owner: allow everything.
3. Other members: `READ` is allowed everywhere. `WRITE` is allowed everywhere except `announcement`.

Creating a category or a channel is for the owner only. `ServerService` checks this through the `server_member_access` view. Managing an existing channel uses `ServerAccess.requireManageChannel` instead. The web shows the add buttons from `can_create_channel` in `GET /servers/{server_id}` and does not work out ownership itself.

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
| DM participants (PP-50) | 영민 | Insert a `channels` row, add a participant table keyed by `channel_id` and `user_id`, then add the DM rule inside `ChannelAccess`. Nothing here stops two `direct` rows for the same pair, so handle simultaneous requests |
| Roles (PP-103) | 영민 | Extend the role IDs allowed by `server_member_roles` with a new migration. A member can hold several roles, and roles have an order. Ownership stays in `servers.owner_user_id`, so do not store an owner role |
| Channel permissions (PP-104) | 영민 | Needs PP-103. Store channel, receiver (everyone, a role or a user) and permissions. Read them in `ChannelAccess` after step 2. Where a channel has its own settings, they replace the defaults in step 3; otherwise every member could still read a private channel. Add values such as connect and speak to `ChannelPermission` when something checks them |
| Private channels (PP-105) | 상철 | Uses the rows from PP-104. Losing access must also stop new events on open connections |
| Voice channels (PP-57) | 상철 | Until this exists, `participants` is 0 and `langs` is empty. Link the channel to its current room. A party room is deleted after it ends, so never use `room_id` as the channel's identity |

Merge these tables first. Messages, DM participants and roles can then proceed in parallel. PP-104 needs PP-103, and PP-105 needs PP-104. DM messages stay closed until the DM rule exists.

Sending an event to everyone in a channel needs a list of readers. Add that method to `ChannelAccess` instead of writing the rule again in the WebSocket code.

## Decisions and reasons

| Decision | Rejected | Reason |
|---|---|---|
| One member list per server | A list per channel | Joining, leaving and adding a channel each change one row or none |
| Give permissions to roles by default, and to a single user only as an exception (PP-104) | Naming every reader of each channel | Changing a person's role opens or closes every matching channel at once |
| Check permissions, not role names | Fixed role checks in code | Servers define their own levels, so a new level needs data, not code |
| Owner always has every permission | Owner checked only for announcements | A restricted channel would otherwise lock out its own owner |
| Message, DM participant and role tables left out | Creating drafts of them here | Their owners decide the columns, and merged migrations cannot be edited |

## Not decided

- `server.updated` after creating a category or a channel. Nothing sends it yet, because only room sockets exist. 소희 owns the socket.
- Proposal for PP-103: every server starts with admin and moderator roles below the owner, and each server defines the levels of its other members. A single level number cannot separate two groups of equal rank, such as a Korean and an English team channel.
- Whether PP-104 also stores denials, and which rule wins when a user's own setting and a role setting conflict.
- Leaving or deleting a server. No leave API exists. Removing a membership now cascades to its role assignments only.

## Check

Docker must be running.

```powershell
cd backend
.\gradlew.bat test --tests "*ChannelAccessTests"
```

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

PP-103에서 사용자 정의 역할과 겸임을 도입할 때 단일 표시 역할과 배정 제약을 재검토한다. PP-104의 채널별 설정과 음성 권한은 이번 변경에 포함하지 않는다.

### 7. 검증 결과 및 남은 한계

2026-12-30 [서버 시험](../../backend/src/test/java/com/pingpong/api/member/ServerMemberTests.java)에서 자기 승격 차단, 반복 지정·회수, 탈퇴 시 배정 삭제와 회수 후 관리 거절을 확인했다. [웹과 서버 연동](../api-integration.md)은 테스트 세션과 로컬 Chromium·Spring·PostgreSQL·Redis로 확인했다. 실제 로그인과 서버 선택, 채널·멤버 관리 API에서의 공용 검사 호출, 배포 시험은 남아 있다.
