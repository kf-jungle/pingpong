# 백엔드: API 서버

> **목업:** 이 폴더의 코드와 설정, 아래의 도구별 규칙은 확정이 아니다. 담당자가 정하면 이 파일도 함께 고친다.

- 패키지는 `com.pingpong.api.<기능>`이다. 예: `room/RoomController.java`, `RoomService.java`, `RoomRepository.java`
- 컨트롤러는 요청 형식, 서비스는 권한·정원·동의와 트랜잭션, 저장소는 데이터 접근을 맡는다.
- 공개 REST 경로는 `/api/v1`로 시작한다.
- DTO는 `JoinRoomRequest`, `JoinRoomResponse`처럼 짓는다. 엔티티를 그대로 응답하지 않는다.
- JSON의 `snake_case` 변환은 `application.yaml`에서 한 번에 한다. 필드마다 `@JsonProperty`를 붙이지 않는다.
- 외부 모델 호출은 트랜잭션 밖에서 하고 시간 제한을 둔다.

## DB 변경

- 테이블은 `src/main/resources/db/migration/`의 SQL 파일로만 바꾼다.
- 파일 이름은 만든 시각으로 짓는다. 예: `V20261224_1330__create_room.sql`. 번호가 겹치지 않는다.
- `main`에 합친 파일은 고치지 않는다. 바꿀 것이 있으면 새 파일을 만든다.
- (제안) 회원, 방, 참여자처럼 여러 기능이 쓰는 테이블은 DB 담당에게 리뷰를 받는다.

## 테스트

- DB나 Redis가 필요한 테스트는 `TestcontainersConfiguration`을 가져와 진짜 PostgreSQL과 Redis로 돌린다.

## 아직 없는 것

- Spring Security는 넣지 않았다. 인증을 만들 때 추가한다. 그 전에는 모든 경로가 열려 있으므로 외부에 배포하지 않는다.
