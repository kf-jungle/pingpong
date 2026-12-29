# PingPong agent instructions

Shared rules for AI coding tools and people. Folder-specific rules are in the sections below.
Run and check commands are in `README.md`.

## Decisions and mockups

- Check "지금 상태" in `README.md` for provisional code, tools and configuration. Adapt these to the task. File names and libraries in folder sections are examples.
- `docs/api/` is the source of truth for API specs. The Notion API pages are frozen, so change `docs/api/` in the same PR as the code. Team Notion is the source of truth for product requirements, architecture decisions and code conventions. `CONTRIBUTING.md` is the source of truth for Git collaboration rules. Link to relevant decisions instead of maintaining duplicate specs.
- Follow clear decisions when updating a mockup. Make routine implementation choices locally. Ask the owner only when an unresolved decision affects shared behavior, compatibility or data safety. Continue independent work.

## Work from the shared Markdown

- Open only the relevant [feature](docs/features/README.md), its keys in [agreements](docs/agreements/README.md), callers, consumers and tests. Check [decisions](docs/decisions/README.md) and [open questions](docs/guide/issues.md). If code conflicts with a decision, show both sources, the proposed change and who it affects. Silence is not approval.
- Follow the [workflow](docs/guide/process.md). Keep plans on the issue. Map each acceptance criterion to a test or an explicit gap. Use the highest [review tier](docs/COLLABORATION.md), including T1 for cascading outages. State the tier and evidence. For T1/T2, name [who checks what](docs/guide/responsibilities.md). Update only the [source](docs/README.md) of changed facts.

## Architecture rules

- **Only the API server writes** to PostgreSQL and Redis. The worker only reads Redis.
- The worker reports to the API server over internal HTTP.
- The original-voice call must keep working when interpretation stops.
- Files are uploaded directly to S3, not through the API server.

## Code

- Use English for production identifiers and file names. Write comments and test descriptions in Korean. Follow the local test naming style. Comments explain why.
- Group code by feature, such as `room`, `chat`, `glossary`.
- Use `snake_case` for JSON fields and DB columns, and `camelCase` inside TypeScript and Java.
- Use UTC ISO 8601 for timestamps. Put the unit in durations, such as `duration_ms`.
- Identify participants by `participantId`, never by nickname.
- Branch on error codes such as `ROOM_FULL`, not on message text. Never swallow exceptions in an empty `catch`.
- Include related callers, tests and docs needed for the change. Keep unrelated refactors and reformatting separate.
- Solve the problem with the existing structure first. Before adding a dependency, auth method, abstraction or new layer, check why the current one is not enough and whether the benefit is worth the added complexity (KISS). If you add one, give the reason in the PR.
- Build only what the current task needs, not what might be needed later (YAGNI).
- Keep each rule, format and setting in one place and refer to it (DRY, SSOT). Do not merge code that only looks similar.

## Frontend (`frontend/`)

- Group feature code together, for example in `src/features/room/`. Extract shared components and hooks where useful.
- Validate untrusted responses and convert `snake_case` at the API or event boundary. Type assertions alone do not validate data.
- Keep the call connection alive across screen changes. Clean up view subscriptions on unmount. Release session tracks and subscriptions when the call ends or the session is replaced.
- Use configured endpoints. The current dev server proxies `/api` and `/ws` to the API server.
- Environment variables starting with `VITE_` are visible in the browser. Never put secrets in them.
- Give icon-only buttons an accessible name and expose toggle state (e.g. `aria-pressed` for toggle buttons).

## Backend (`backend/`)

- Group features under `com.pingpong.api.<feature>`. Keep request handling, business rules (permissions, capacity, consent) and persistence distinct. Introduce controllers, services and repositories as needed.
- Public REST paths start with `/api/v1`.
- Name DTOs like `JoinRoomRequest` and `JoinRoomResponse`. Never return entities directly.
- Rely on the global `snake_case` setting in `application.yaml`. Use field annotations for exceptions required by a contract.
- Call external models outside transactions and set a timeout.

### Database changes

- With the current Flyway setup, put schema changes in `src/main/resources/db/migration/`. Choose a unique version, e.g. `V20261224_1330__create_room.sql`.
- Leave merged migrations and those applied in shared environments intact. Add a new migration instead.
- Flag changes to any DB table for affected reviewers. Coordinate breaking changes before rollout.

### Tests

- Use focused unit tests for isolated logic. Test database and Redis behavior against the relevant real service. The current integration tests use `TestcontainersConfiguration`.

### Auth and errors

- `/api/v1/rooms/{room_id}/**` needs a `room_token`, except `/rooms/draft`. All `/internal/**` requests need the worker Bearer token (`VOICE_CLONE_WORKER_TOKEN`). Everything else needs a login session unless `auth/SecurityConfig` lists it as public. Add new public paths there.
- A missing or invalid `room_token` returns 401 `ROOM_TOKEN_INVALID`, and a missing login session returns 401 `LOGIN_REQUIRED`. The screen sends the first to re-entry by invite code and the second to login.
- In room controllers take `@AuthenticationPrincipal RoomParticipant`. The token is already checked against the path's room. Check host or member permissions in the feature.
- Reject requests with `throw new ApiException(ErrorCode.ROOM_FULL)`. Add new codes to `ErrorCode` and the error code table in `docs/api/overview.md` together.
- Before entry (creating a room, joining by invite, voice samples) take `CurrentUser.of(request)`. It creates the guest session on first use, so call it after validating the input.
- After saving a participant call `RoomTokenService.issueTokens`. On leave or kick, commit the change first and then call `CallConnectionService.disconnect`. Do not call it on a dropped connection, or the participant cannot reconnect.
- `/ws/rooms/{room_id}` accepts any handshake. The handler must check `RoomTokenService.find(token)` and compare its `roomId` with the path before sending anything.
- Login must save `Authentication` with `ROLE_USER` and the user ID as its name, and change the session ID.

## AI worker (`ai-worker/`)

This folder only handles live voice interpretation during calls. The AI agent and chat translation belong in `backend`.

- Separate orchestration, STT, translation and TTS by responsibility. Split modules as needed. Coordinate changes to shared stage interfaces with affected contributors.
- Normalize model responses and errors within each stage so provider changes stay local where possible.
- Stages report failures and timeouts. Orchestration decides whether to fall back to the original voice.
- Only read Redis. Send status and quality records to the API server's internal API.
- Feed only original microphone tracks to STT. Feeding interpreted audio back in creates an endless loop.
- Fix the language and glossary version when an utterance starts. Changed settings apply from the next utterance.
- Annotate argument and return types on async functions. Set timeouts on model calls and cancel pending work when the room ends.
- Centralize environment settings (currently `interpretation/config.py`) and pass them to stages.

## Secrets and personal data

- This repository is public. Never commit keys, tokens, `.env` or voice recordings.
- Add new environment variables to `.env.example` with fake values.
- Never log raw audio, conversation text, translations, auth tokens, or invite and room codes.

## Git

- Follow the target branch’s approval requirements until it adopts the [tier rules](CONTRIBUTING.md#승인). Under those rules T1 requires direct owner verification, including affected owners. A sole owner may verify their own isolated work. For T2 notify affected owners and wait only where required. Verified T3 needs no human review. Always use a PR, passing CI, resolved threads and squash merge. Reclassify after each push.
- When starting work, reuse the branch if one already exists for it; otherwise branch from the latest `main`. If the branch is not on the remote yet, run `git push -u origin HEAD` before writing code, without an empty commit or placeholder code.
- The team tracks progress in Jira. Keep the issue status current through the Jira MCP: `진행 중` when work starts, `리뷰 중` when the PR opens, `완료` when it merges. If you cannot change it, tell the author.
- The GitHub–Jira automation is off until 2027-01-23. Until then, right after creating a GitHub issue, create the matching Jira issue through the Jira MCP and add its PP key to the start of the GitHub issue title, like `[PP-147] [기능] …`. Search Jira for an existing one first. This is a temporary exception to `CONTRIBUTING.md` sections 1 and 6.
- Before any issue, branch, commit, push, PR, review or merge work, read `CONTRIBUTING.md` and follow it over your default Git habits. Fill in the PR template and issue forms even when using the CLI.
- Before opening a PR, handle the review requests already waiting for the author first.
- Follow [AI review](CONTRIBUTING.md#ai-리뷰). Review the full diff once against required behavior, try to reproduce suspected defects safely and distinguish reproduced findings from code-only observations. After fixes review the corrected parts and run related regression checks. Stop when only minor suggestions remain. Never report unverified criteria as passed.
- The author classifies impact first. Check [all groups](CONTRIBUTING.md#review-scope), permissions, consent, audio and rules regardless of path. Verify required confirmations or flag missing evidence. For every explicit [Discord agreement](docs/decisions/README.md#discord), choose exactly one [record location](docs/README.md#record) by scope and append one line under its #history anchor. Use docs/features/<area>.md for internal behavior, docs/agreements/README.md with the key for cross-feature contracts, or docs/decisions/README.md for team policy. Link the record from the PR. Never infer assent or publish private messages or links.
- When reviewing a PR, focus on core features, integration between parts, and basic failure handling.
- Read `.github/pull_request_template.md` before writing a PR body and follow the instructions in its comments. Keep the body short, but clear enough that a teammate understands the change without the code. Add "자세한 설명" only when needed. For T1/T2 tag affected owners with the GitHub IDs listed there.
- Leave the author checklist unticked until the author confirms each item.
- Identify risks to API or event formats, database tables, Redis keys, auth, secrets, deployment and shared components. Notify affected owners and include the risks under 위험 변경. Use the target branch rules for required approvals.
- When an API or event format changes, update its spec in `docs/api/`, its example in `contracts/` and the affected producer and consumer tests in the same PR. If one side is still missing, use the example as a fixture and note the gap.

## Before saying it is done

- Run the relevant checks from `README.md` for affected code. For docs-only changes, check accuracy, references and formatting. Report results and any skipped checks in the response, and in the PR body under "확인한 방법" and "확인하지 않은 것" when there is one.
- Do not delete or skip existing tests to make checks pass.
- Write a handoff document in `docs/handoff/` only when someone else takes over unfinished work.
