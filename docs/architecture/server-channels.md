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
| `channel_categories` | a heading that groups channels | belongs to one server |
| `channels` | a server channel or a DM | `type`: `text`, `voice`, `announcement`, `direct`, `group` |

- A DM is a `channels` row with `server_id` null and `type` `direct` or `group`. Messages therefore reference `channel_id` only and never need to know which kind it is.
- The database generates the IDs (`s_`, `cat_`, `c_`). Read them with `RETURNING`.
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
| Roles (PP-103) | 영민 | Reference `server_members`. A member can hold several roles, and roles have an order. Ownership stays in `servers.owner_user_id`, so do not store an owner role |
| Channel permissions (PP-104) | 영민 | Needs PP-103. Store channel, receiver (everyone, a role or a user) and permissions. Read them in `ChannelAccess` after step 2. Where a channel has its own settings, they replace the defaults in step 3; otherwise every member could still read a private channel. Add values such as connect and speak to `ChannelPermission` when something checks them |
| Private channels (PP-105) | 상철 | Uses the rows from PP-104. Losing access must also stop new events on open connections |
| Voice channels (PP-57) | 상철 | Link the channel to its current room. A party room is deleted after it ends, so never use `room_id` as the channel's identity |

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

- Proposal for PP-103: every server starts with admin and moderator roles below the owner, and each server defines the levels of its other members. A single level number cannot separate two groups of equal rank, such as a Korean and an English team channel.
- Whether PP-104 also stores denials, and which rule wins when a user's own setting and a role setting conflict.
- Leaving or deleting a server. No API exists and no `ON DELETE CASCADE` is set.

## Check

Docker must be running.

```powershell
cd backend
.\gradlew.bat test --tests "*ChannelAccessTests"
```
