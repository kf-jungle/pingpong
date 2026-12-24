# Frontend: web

- Group feature code together, for example in `src/features/room/`. Extract shared components and hooks where useful.
- Validate untrusted responses and convert `snake_case` at the API or event boundary. Type assertions alone do not validate data.
- Keep the call connection alive across screen changes. Clean up view subscriptions on unmount. Release session tracks and subscriptions when the call ends or the session is replaced.
- Use configured endpoints. The current dev server proxies `/api` and `/ws` to the API server.
- Environment variables starting with `VITE_` are visible in the browser. Never put secrets in them.
- Give icon-only buttons an accessible name and expose toggle state (e.g. `aria-pressed` for toggle buttons).
