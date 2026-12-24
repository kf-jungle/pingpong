# Backend: API server

- Group features under `com.pingpong.api.<feature>`. Keep request handling, business rules (permissions, capacity, consent) and persistence distinct. Introduce controllers, services and repositories as needed.
- Public REST paths start with `/api/v1`.
- Name DTOs like `JoinRoomRequest` and `JoinRoomResponse`. Never return entities directly.
- Rely on the global `snake_case` setting in `application.yaml`. Use field annotations for exceptions required by a contract.
- Call external models outside transactions and set a timeout.

## Database changes

- With the current Flyway setup, put schema changes in `src/main/resources/db/migration/`. Choose a unique version, e.g. `V20261224_1330__create_room.sql`.
- Leave merged migrations and those applied in shared environments intact. Add a new migration instead.
- Flag changes to shared tables (users, rooms, participants) for affected reviewers. Coordinate breaking changes before rollout.

## Tests

- Use focused unit tests for isolated logic. Test database and Redis behavior against the relevant real service. The current integration tests use `TestcontainersConfiguration`.

## Not included yet

- Spring Security is not installed. Add it with authentication. Until then every path is open, so do not deploy this publicly.
