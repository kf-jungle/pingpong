# Backend: API server

> **Mockup:** the code and configuration in this folder and the tool-specific rules below are not final. When the owner decides, update this file too.

- Packages are `com.pingpong.api.<feature>`, such as `room/RoomController.java`, `RoomService.java`, `RoomRepository.java`.
- Controllers handle request format; services handle permissions, capacity, consent and transactions; repositories handle data access.
- Public REST paths start with `/api/v1`.
- Name DTOs like `JoinRoomRequest` and `JoinRoomResponse`. Never return entities directly.
- `application.yaml` converts JSON to `snake_case` globally. Do not add `@JsonProperty` to each field.
- Call external models outside transactions and set a timeout.

## Database changes

- Change tables only through SQL files in `src/main/resources/db/migration/`.
- Name each file by its creation time, such as `V20261224_1330__create_room.sql`, so versions do not collide.
- Never edit a file already merged into `main`. Add a new file instead.
- (Proposal) Tables shared by several features, such as users, rooms and participants, need a review from the DB owner.

## Tests

- Tests that need the database or Redis import `TestcontainersConfiguration` and run against real PostgreSQL and Redis.

## Not included yet

- Spring Security is not installed. Add it with authentication. Until then every path is open, so do not deploy this publicly.
