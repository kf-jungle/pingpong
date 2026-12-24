# Frontend: web

> **Mockup:** the code and configuration in this folder and the tool-specific rules below are not final. When the owner decides, update this file too.

- Put files under `src/features/<feature>/`, such as `features/room/ParticipantList.tsx`, `useRoomEvents.ts`, `roomApi.ts`.
- Components handle display and input, hooks handle subscribe and cleanup, and API modules convert requests and responses. Convert `snake_case` only in API and event modules.
- Receive external responses as `unknown` and validate them. Do not skip this with `any` or `as Room`.
- The room session owns the call connection. Keep it alive across screen changes, and release tracks and subscriptions only on leave.
- Do not hardcode server addresses. Call `/api` and `/ws`; the dev server proxies them to the API server.
- Environment variables starting with `VITE_` are visible in the browser. Never put secrets in them.
- Add `aria-label` to icon-only buttons and `aria-pressed` to toggle buttons.
- Use TypeScript 6.0. Upgrade once `typescript-eslint` supports 7.
