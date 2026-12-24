# PingPong agent instructions

Shared rules for AI coding tools and people. Folder-specific rules are in each folder's `AGENTS.md`.
Run and check commands are in `README.md`.

## Settled vs. mockup

- Everything except the folder layout and this file (code, configuration, library choices) is a **mockup**. The list is in `README.md` under "지금 상태".
- Do not treat a mockup as a team decision. If it conflicts with the owner's decision or the Notion docs, fix the mockup.
- Do not change an owner's design to fit a mockup.

## Source documents

The team Notion is the source of truth for the PRD, API spec, ADR and code convention. Do not copy them here.
If the spec and the code disagree, do not pick one yourself. Ask the owner.

## Architecture rules

- **Only the API server writes** to PostgreSQL and Redis. The worker only reads Redis.
- The worker reports to the API server over internal HTTP.
- The original-voice call must keep working when interpretation stops.
- Files are uploaded directly to S3, not through the API server.

## Code

- Write identifiers and file names in English. Write comments and test names in Korean. Comments explain why.
- Group code by feature, such as `room`, `chat`, `glossary`.
- Use `snake_case` for JSON fields and DB columns, and `camelCase` inside TypeScript and Java.
- Use UTC ISO 8601 for timestamps. Put the unit in durations, such as `duration_ms`.
- Identify participants by `participantId`, never by nickname.
- Branch on error codes such as `ROOM_FULL`, not on message text. Never swallow exceptions in an empty `catch`.
- Change only what was asked. Keep whole-file reformatting separate from feature changes.

## Secrets and personal data

- This repository is public. Never commit keys, tokens, `.env` or voice recordings.
- Add new environment variables to `.env.example` with fake values.
- Never log raw audio, conversation text, translations, auth tokens or invite codes.

## Git

- Do not push directly to `main`. Name branches like `feat/room-join` or `fix/room-reconnect`.
- Write commit messages in Korean, like `fix(room): 재연결 시 퇴장한 참여자를 목록에서 제거`.
- Commit types are `feat`, `fix`, `refactor`, `test`, `docs`.
- When an API or event format changes, update the example in `contracts/` and the tests on both sides in the same PR.

## Before saying it is done

- Actually run the checks for the folders you changed and put the results in the PR. State what you did not run.
- Write a handoff document in `docs/handoff/` only when someone else takes over unfinished work.
