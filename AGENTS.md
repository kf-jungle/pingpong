# PingPong agent instructions

Shared rules for AI coding tools and people. Folder-specific rules are in each folder's `AGENTS.md`.
Run and check commands are in `README.md`.

## Decisions and mockups

- Check "지금 상태" in `README.md` for provisional code, tools and configuration. Adapt these to the task. File names and libraries in folder guides are examples.
- Team Notion is the source of truth for product requirements, APIs, architecture decisions and conventions. Link to relevant decisions instead of maintaining duplicate specs.
- Follow clear decisions when updating a mockup. Make routine implementation choices locally. Ask the owner only when an unresolved decision affects shared behavior, compatibility or data safety. Continue independent work.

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

## Secrets and personal data

- This repository is public. Never commit keys, tokens, `.env` or voice recordings.
- Add new environment variables to `.env.example` with fake values.
- Never log raw audio, conversation text, translations, auth tokens or invite codes.

## Git

- Do not push directly to `main`. Name branches like `feat/room-join` or `fix/room-reconnect`.
- Write commit messages in Korean, like `fix(room): 재연결 시 퇴장한 참여자를 목록에서 제거`.
- Commit types are `feat`, `fix`, `refactor`, `test`, `docs`.
- When an API or event format changes, update its example in `contracts/` and the affected producer and consumer tests in the same PR. If one side is still missing, use the example as a fixture and note the gap.

## Before saying it is done

- Run the relevant checks from `README.md` for affected code. For docs-only changes, check accuracy, references and formatting. Report results and any skipped checks in the response or PR.
- Write a handoff document in `docs/handoff/` only when someone else takes over unfinished work.
