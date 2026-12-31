# Server channels: design for AI agents

Read this before writing code that touches servers, channels, channel messages, DMs, roles or channel permissions. The short Korean version for people is [상시 서버와 채널](../features/chat.md#server). If this page and the code differ, trust the code and fix this page in the same PR.

- Owner: 상철 (`Shirokuma0704`). Issue: PP-32.
- Schema: [`V20261229_1710__create_server_channels.sql`](../../backend/src/main/resources/db/migration/V20261229_1710__create_server_channels.sql)
- Access check: [`ChannelAccess`](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java)
- Create and read servers, categories and channels (PP-57): [`ServerService`](../../backend/src/main/java/com/pingpong/api/server/ServerService.java), tests in [`ServerServiceTests`](../../backend/src/test/java/com/pingpong/api/server/ServerServiceTests.java)
- Invite links (PP-59): [`ServerInviteService`](../../backend/src/main/java/com/pingpong/api/server/ServerInviteService.java), tests in [`ServerInviteTests`](../../backend/src/test/java/com/pingpong/api/server/ServerInviteTests.java). The only way into someone else's server
- Web menu: [`ServerSwitch`](../../frontend/src/features/channel/ServerSwitch.tsx) switches servers, [`ServerChannels`](../../frontend/src/features/channel/ServerChannels.tsx) lists the channels. The address (`server_id`, `channel_id`) alone decides what is open
- Working example and tests: [`ChannelAccessTests`](../../backend/src/test/java/com/pingpong/api/server/ChannelAccessTests.java)

## Model

| Table | One row is | Notes |
|---|---|---|
| `servers` | a server | `owner_user_id` is the only place that says who owns it |
| `server_members` | one member of one server | includes the owner. No channel column |
| `server_invites` | one invite link | [PP-59](#pp-59). Ended links stay, so a deleted link answers 410 and an unknown one 404 |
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
| Invite permission | 영민, 상철 | Owners and administrators invite today. When roles carry permissions (PP-103), add an invite permission and change only `ServerAccess.canInvite`. Links, the list and the web screen all follow it |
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

- `server.updated` after creating a category or a channel, or after someone joins. Nothing sends it yet, because only room sockets exist. 소희 owns the socket.
- Proposal for PP-103: every server starts with admin and moderator roles below the owner, and each server defines the levels of its other members. A single level number cannot separate two groups of equal rank, such as a Korean and an English team channel.
- Whether PP-104 also stores denials, and which rule wins when a user's own setting and a role setting conflict.
- Leaving or deleting a server. No leave API exists. The APIs that remove or ban a member still answer 501, so deleting a link does not remove the people who already joined. When bans work, `ServerInviteService.join` must refuse a banned user. Removing a membership now cascades to its role assignments only.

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

PP-103에서 사용자 정의 역할과 겸임을 도입할 때 단일 표시 역할과 배정 제약을 재검토한다. PP-104의 채널별 설정과 음성 권한은 이번 변경에 포함하지 않는다.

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
| 초대하는 사람 | 소유자가 정한 범위. 지금은 소유자와 관리자 | 누가 부를지 소유자가 정한다 | 역할 권한이 생기기 전에는 관리자보다 좁게 나눌 수 없다 | 선택 |
| 링크 개수 | 여러 개 | 올린 곳마다 따로 끊는다 | 목록이 쌓이고 개수 제한이 필요하다 | 제외 |
| 링크 개수 | 한 사람당 서버마다 하나 | 무엇이 유효한지 헷갈리지 않는다 | 새로 만들면 앞 링크가 끝난다 | 선택 |
| 기간 | 만료 없음만 | 고를 것이 없다 | 퍼진 링크가 계속 열려 있다 | 제외 |
| 기간 | 1일, 7일, 만료 없음 | 퍼진 링크가 저절로 끝난다 | 고를 것이 하나 늘어난다 | 선택. 처음 값은 7일 |
| 횟수 제한 | 함께 넣기 | 인원을 정해 부른다 | 동시에 가입할 때의 계산과 화면이 늘어난다 | 다음으로 미룸 |

### 4. 최종 결정과 선택 이유

- 초대할 수 있는지는 `ServerAccess.canInvite` 한 곳에서 정한다. 권한을 바꿀 때 이곳만 고친다.
- 링크는 만든 사람이 지금도 초대할 수 있을 때만 동작한다. 관리자에서 내려온 사람이 퍼뜨린 링크도 함께 멈춘다. 다시 관리자가 되면 기간이 남은 링크도 다시 동작한다.
- 만든 사람과 소유자가 링크를 지운다. 다른 관리자의 링크는 볼 수만 있다. 목록을 보면 링크를 퍼뜨릴 수 있으므로 초대할 수 있는 사람에게만 보여 준다.
- 끝난 링크를 남겨 만료(410)와 없는 링크(404)를 구분한다. 코드는 방 초대 링크처럼 무작위 UUID로 만든다.
- 링크 화면은 로그인하지 않아도 서버 이름과 인원을 보여 준다. 로그인한 뒤에는 같은 초대 화면으로 돌아온다. 게스트는 가입할 수 없다.

### 5. 의사결정 변경 이력

| 날짜 | 변경 | 이유 |
|---|---|---|
| 2026-12-31 | 초대하는 사람을 멤버 누구나에서 소유자와 관리자로 변경 | 서버 소유자가 초대할 사람의 범위를 정하게 한다 |
| 2026-12-31 | 만료 없음만 두던 명세에 1일과 7일을 추가 | 퍼진 링크가 저절로 끝나게 한다 |

### 6. 미결정 사항 및 보류 사유·재검토 조건

| 항목 | 보류한 이유 | 다시 볼 때 |
|---|---|---|
| 역할별 초대 권한 | 역할에 권한을 담는 작업이 진행 중이다 | PP-103이 합쳐진 뒤 영민과 정한다 |
| 사용 횟수 제한 | 기간과 만드는 사람을 이미 제한했다 | 사용자가 요청할 때 |
| 가입을 멤버에게 알리는 `server.updated` | 서버 멤버에게 보내는 소켓이 없다 | 소희와 회원 소켓을 정할 때 |
| 멤버 내보내기와 차단 | 링크를 지워도 이미 가입한 사람은 남는다. 차단한 사람이 링크로 다시 들어오는 것도 막아야 한다 | 내보내기와 차단 API를 만들 때 |

### 7. 검증 결과 및 남은 한계

2026-12-31 [서버 시험](../../backend/src/test/java/com/pingpong/api/server/ServerInviteTests.java)에서 권한, 기간, 동시에 만들기, 반복 가입, 삭제, 만든 사람의 권한 회수를 실제 PostgreSQL로 확인했다. 로컬 Chromium·Spring·PostgreSQL·Redis에서는 두 회원으로 링크 만들기, 로그인 뒤 돌아오기, 가입, 다시 가입, 지운 링크의 만료 안내를 확인했다. 배포 서버와 실제 Google 로그인은 확인하지 않았다.
