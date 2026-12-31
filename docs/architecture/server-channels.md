# Server channels: design for AI agents

Read this before writing code that touches servers, channels, channel messages, DMs, roles or channel permissions. The short Korean version for people is [상시 서버와 채널](../features/chat.md#server). If this page and the code differ, trust the code and fix this page in the same PR.

- Owner: 상철 (`Shirokuma0704`). Issue: PP-32.
- Schema: [`V20261229_1710__create_server_channels.sql`](../../backend/src/main/resources/db/migration/V20261229_1710__create_server_channels.sql)
- Access check: [`ChannelAccess`](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java)
- Working example and tests: [`ChannelAccessTests`](../../backend/src/test/java/com/pingpong/api/server/ChannelAccessTests.java)

## Model

| Table | One row is | Notes |
|---|---|---|
| `servers` | a server | `owner_user_id` is the only place that says who owns it |
| `server_members` | one member of one server | includes the owner. No channel column |
| `server_member_roles` | one assigned role for one server member | [PP-102](#pp-102) supports only `admin`. Ownership stays in `servers` |
| `server_custom_roles` | a [server-defined role](#pp-103) | Name, color, position and the two management permissions |
| `server_custom_role_assignments` | a member holding one server-defined role | Both references include the server ID. Leaving or deleting the role removes the assignment |
| `channel_categories` | a heading that groups channels | belongs to one server |
| `channels` | a server channel or a DM | `type`: `text`, `voice`, `announcement`, `direct`, `group` |

- A DM is a `channels` row with `server_id` null and `type` `direct` or `group`. Messages therefore reference `channel_id` only and never need to know which kind it is.
- The database generates the IDs (`s_`, `cat_`, `c_`, `r_`). Read them with `RETURNING`.
- Create a server and its owner's member row in one transaction. A deferred foreign key rejects the commit if the owner is not in `server_members`, and also if someone removes the owner from it.

## Access rule

Call `ChannelAccess.require(userId, channelId, permission)` before the action. It throws `FORBIDDEN`. Use `can(...)` when you need a boolean. Order of checks:

1. No such channel, a DM, or a user who is not a member of the server: deny. The answer is the same in each case, so it does not reveal whether the channel exists.
2. Server owner: allow everything.
3. Other members: `READ` is allowed everywhere. `WRITE` is allowed everywhere except `announcement`.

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
| Roles (PP-103) | 영민 | Use [ServerAccess](#pp-103) for management. Its `server_management_access` view combines custom assignments with ownership and administrator status. `server_member_roles` still holds only `admin` |
| Channel permissions (PP-104) | 영민 | Needs PP-103. Store channel, receiver (everyone, a role or a user) and permissions. Read them in `ChannelAccess` after step 2. Where a channel has its own settings, they replace the defaults in step 3; otherwise every member could still read a private channel. Add values such as connect and speak to `ChannelPermission` when something checks them |
| Private channels (PP-105) | 상철 | Uses the rows from PP-104. Losing access must also stop new events on open connections |
| Voice channels (PP-57) | 상철 | Link the channel to its current room. A party room is deleted after it ends, so never use `room_id` as the channel's identity |

PP-104 needs PP-103, and PP-105 needs PP-104. DM messages stay closed until the DM rule exists.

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

[PP-103](#pp-103)에서 기본 역할 표시를 유지하고 서버별 배정 목록을 추가했다. PP-104의 채널별 설정과 음성 권한은 이번 변경에 포함하지 않는다.

### 7. 검증 결과 및 남은 한계

2026-12-30 [서버 시험](../../backend/src/test/java/com/pingpong/api/member/ServerMemberTests.java)에서 자기 승격 차단, 반복 지정·회수, 탈퇴 시 배정 삭제와 회수 후 관리 거절을 확인했다. [웹과 서버 연동](../api-integration.md)은 테스트 세션과 로컬 Chromium·Spring·PostgreSQL·Redis로 확인했다. 실제 로그인과 서버 선택, 채널·멤버 관리 API에서의 공용 검사 호출, 배포 시험은 남아 있다.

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

`server_management_access`는 멤버마다 두 권한을 각각 `BOOL_OR`로 합산한다. 최상위 역할만 적용하면 다른 역할로 받은 권한을 잃는다. 순위는 관리 대상과 비교할 때만 사용한다. 예를 들어 두 역할 중 하나에만 멤버 관리가 있어도 상대보다 높은 역할을 하나라도 가지고 있다면 그 상대를 관리할 수 있다. 동급이면 거절한다.

변경 요청은 같은 서버의 행을 잠근 뒤 소유자를 확인한다. 순서를 옮길 때는 이동 구간만 한꺼번에 갱신한다. 같은 서버에서 동시 편집을 직렬화하는 비용이 있지만 순위 중복과 배정 도중 삭제를 막는다. [웹](../../frontend/src/features/moderation/ServerRoles.tsx)은 응답이 유실되어도 쓰기를 반복하지 않고 명단과 역할 목록을 다시 조회한다. 편집할 때는 변경한 필드만 전송해 다른 화면에서 회수한 권한을 이름 변경으로 되살리지 않는다.

### 5. 의사결정 변경 이력

| 날짜 | 결정과 이유 | 결정 주체 |
|---|---|---|
| 2026-12-31 | 겸임한 역할의 권한을 합산하고, 별도 채널 기능은 제외한다. | PP-103 담당자 |
| 2026-12-31 | PP-102의 두 관리 검사에만 적용하고 역할 편집·배정은 소유자에게 한정한다. 관리 권한을 위임받아도 상위 역할을 부여할 수 없게 한다. | 구현 선택, T1 확인 대상 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

채널별 예외, 초대, 음성 접속·발언은 PP-104에서 별도로 정한다. 채널 생성·편집·삭제와 비공개 채널 접근은 PP-57·105 연동 때 담당자와 확인한다. 기존 [문자 채널 접근 검사](../features/chat.md#server)는 유지한다.

### 7. 검증 결과 및 남은 한계

[서버 시험](../../backend/src/test/java/com/pingpong/api/member/ServerMemberTests.java)에서 순위 역전 후 관리 거절, 겸임 합산, 배정 회수·역할 삭제 직후 재판정, 탈퇴 후 재가입을 확인했다. [웹 시험](../../frontend/src/features/moderation/ServerRoles.test.tsx)은 모의 응답으로 저장·재조회와 오류 복구를 확인한다. 12월 31일 로컬 Chromium에서 테스트 회원으로 Spring MVC와 PostgreSQL을 연결해 생성·순위 변경·겸임·회수·삭제 및 소유자 변경 후 403과 목록 갱신을 확인했다. 이전 화면에서 이름을 저장하면 다른 화면에서 회수한 권한까지 복원되던 현상을 재현했다. 변경 필드만 보낸 뒤 같은 시험에서 권한이 회수된 채 유지됐다. 동시 순서 변경, 삭제와 배정의 동시 요청, 생성 응답 유실 뒤 단일 생성도 확인했다. 로그인과 현재 방 조회는 모의 응답을 사용했다. 실제 채널 관리 API 호출 및 배포 검증은 남아 있다.
