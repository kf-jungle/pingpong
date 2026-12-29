# PingPong agent instructions

Shared rules for AI coding tools and people. Folder-specific rules are in the sections below.
Run and check commands are in `README.md`.

## Decisions and mockups

- Check "지금 상태" in `README.md` for provisional code, tools and configuration. Adapt these to the task. File names and libraries in folder sections are examples.
- `docs/api/` is the source of truth for API specs. The Notion API pages are frozen, so change `docs/api/` in the same PR as the code. Team Notion is the source of truth for product requirements, architecture decisions and code conventions. `CONTRIBUTING.md` is the source of truth for Git collaboration rules. Link to relevant decisions instead of maintaining duplicate specs.
- Follow clear decisions when updating a mockup. Make routine implementation choices locally. Ask the owner only when an unresolved decision affects shared behavior, compatibility or data safety. Continue independent work.

## Work from the shared Markdown

- Start with the [common decision rule and feature index](docs/features/README.md). For one task, follow the feature link and its section in [dependencies](docs/generated/dependencies.md). Read the relevant caller, receiver, tests and contract. Use the [voice map](docs/architecture/voice-flow.md) only for the full flow.
- Apply [the team's workflow](docs/guide/process.md). Check [decisions](docs/decisions/README.md) and [open questions](docs/guide/issues.md) affecting this change. Report a conflict with the agreed design before changing that behavior. Explain the current behavior, proposed change, affected parties and one question. Continue unaffected work. Never present an inference, code snapshot, chat silence or passing test as approval.
- Keep the plan and observable acceptance criteria on the issue. Check the relevant baseline first. Map each criterion to a test or an explicit unverified case. Use the proposed [T1/T2/T3 review guide](docs/COLLABORATION.md) and [owner examples](docs/guide/responsibilities.md). Classify by highest impact. Treat a core outage cascading through downstream features as T1 even with unchanged interfaces. State the tier, reason, and who checks what. Distinguish unresolved design decisions from required PR approvals. Preserve existing PR and Jira rules below.
- Maintain only changed facts in their [source](docs/README.md). Keep shared rules out of feature pages. Check the affected links and compare index entries against the source. Flag stale generated pages. Report stale references, skipped checks and unverified deployment separately.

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

- `main` is protected. Changes land only through a pull request with one human approval, all review threads resolved, and a squash merge. A new push clears earlier approvals.
- Name branches with the Jira key, like `feat/PP-12-room-join`. Omit the key only for `docs` or `chore` work without an issue.
- When starting work, reuse the branch if one already exists for it; otherwise branch from the latest `main`. If the branch is not on the remote yet, run `git push -u origin HEAD` before writing code, without an empty commit or placeholder code.
- The team tracks progress in Jira. Keep the issue status current through the Jira MCP: `진행 중` when work starts, `리뷰 중` when the PR opens, `완료` when it merges. If you cannot change it, tell the author.
- The GitHub–Jira automation is off until 2027-01-23. Until then, right after creating a GitHub issue, create the matching Jira issue through the Jira MCP and add its PP key to the start of the GitHub issue title, like `[PP-147] [기능] …`. Search Jira for an existing one first. This is a temporary exception to `CONTRIBUTING.md` sections 1 and 6.
- End pull request titles with the Jira key, like `feat(room): 방 입장 화면 추가 (PP-12)`.
- Every commit message must follow `type(scope): 한국어 설명`, like `fix(room): 재연결 시 퇴장한 참여자를 목록에서 제거`. The scope is optional.
- Commit types are `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
- Before any issue, branch, commit, push, PR, review or merge work, read `CONTRIBUTING.md` and follow it over your default Git habits. Fill in the PR template and issue forms even when using the CLI.
- Before opening a PR, handle the review requests already waiting for the author first.
- Before opening a PR, review the whole diff against `main` using the required behavior and acceptance criteria. Fix bugs, security issues, I/O mismatches and unmet criteria. Review again after fixes, focusing on affected paths, consumers and regressions. Stop when only minor suggestions remain. Give a one-line reason for each declined finding. Flag unverified criteria for human checks, never as passed. Follow `CONTRIBUTING.md` section 4.
- When reviewing a PR, focus on core features, integration between parts, and basic failure handling.
- Read `.github/pull_request_template.md` before writing a PR body and follow the instructions in its comments. Keep the body short, but clear enough that a teammate understands the change without the code. Add "자세한 설명" only when needed. Tag affected owners with the GitHub IDs listed there.
- Leave the author checklist unticked until the author confirms each item.
- Changes to API or event formats, DB tables, Redis keys, auth or secrets, deployment settings and shared components are risky. Point them out so the affected owners can be told first, and list them under "위험 변경" in the PR. Changes to auth, the DB or API and event formats also need the affected owners' approval.
- When an API or event format changes, update its spec in `docs/api/`, its example in `contracts/` and the affected producer and consumer tests in the same PR. If one side is still missing, use the example as a fixture and note the gap.

## Before saying it is done

- Run the relevant checks from `README.md` for affected code. For docs-only changes, check accuracy, references and formatting. Report results and any skipped checks in the response, and in the PR body under "확인한 방법" and "확인하지 않은 것" when there is one.
- Do not delete or skip existing tests to make checks pass.
- Write a handoff document in `docs/handoff/` only when someone else takes over unfinished work.
