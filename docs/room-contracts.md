# 방 입장부터 음성 합성까지 모의 연동 (PP-10)

[입장과 합성 함수 초안](api/tts-room-functions.md)과 [기본 목소리 예시](api/tts-voice.md)를 한 발화로 대조한다. 입장과 음성 합성은 모의 함수로 검사한다. 별도의 통합 시험에서는 PostgreSQL에 참여자를 저장하고, 테스트용 키로 방 토큰과 LiveKit 토큰을 발급한다. LiveKit 서버 접속과 음성 생성·재생은 포함하지 않는다.

## 회원·방·참여자 저장 구조

[Flyway 마이그레이션](../backend/src/main/resources/db/migration/V20261225_1500__create_users_rooms_participants.sql)이 빈 PostgreSQL에 세 테이블을 만든다. 아래 그림은 관계와 참여자 식별에 쓰는 주요 열이다.

```mermaid
erDiagram
    users o|--o{ participants : "회원만 계정 연결"
    rooms ||--o{ participants : "입장 이력"
    users {
        text user_id PK
        text nickname
        text tag
    }
    rooms {
        text room_id PK
        text name
        text game
        text map
        int capacity
        text visibility
    }
    participants {
        text participant_id PK
        text room_id FK
        text user_id FK
        text guest_id
        int number
        text nickname
        boolean is_host
        timestamptz joined_at
        timestamptz left_at
    }
```

- 친구 요청에서 회원 한 명을 찾을 수 있도록 `users`의 닉네임과 네 자리 태그 조합은 고유하다. 닉네임이나 태그 하나만 같은 회원은 등록할 수 있다.
- 참여자는 회원이면 `user_id`만, 게스트면 `guest_id`만 갖는다. 게스트를 가짜 회원으로 만들지 않는다. 게스트 ID는 인증 쿠키 값과 구분한다.
- 방장은 회원 계정 대신 참여자로 구분한다. 임시로 게스트도 방을 만들 수 있다. 방마다 활동 중인 방장은 최대 한 명이다. 임시방 방장 퇴장 시 [승계 규칙](api/p0/room-friend-dm-file.md#delete-roomsroom_idparticipantsme)에 따라 다음 방장을 정한다.
- `left_at`이 비어 있는 동안 같은 방에서 번호와 동일 사용자의 중복 입장을 막는다. 재접속은 기존 참여자와 번호를 유지한다. 퇴장 확정 뒤 번호를 재사용해도 늦게 온 이벤트는 이전 `participant_id`에만 해당한다.
- 참여자별 언어, 통역·복제 설정, 샘플 ID와 동의 여부를 저장한다. 통화 중 음성 사용과 실시간 통역 처리(`ai_processing`)에 동의해야 입장할 수 있다. 개인 목소리 샘플 등록·복제(`voice_sample`)와 대화 기록 저장(`transcript`)은 각각 선택이다. [게스트 입장 예시](../contracts/room/join.request.json)처럼 두 항목에 모두 `false`를 보내면 샘플 없이 기본 음성으로 입장한다.
- [RoomParticipation.isActive](../backend/src/main/java/com/pingpong/api/room/RoomParticipation.java)는 방과 참여자 ID가 모두 일치하고 퇴장이 확정되지 않았을 때만 참이다. 일시적인 연결 끊김은 퇴장으로 확정하지 않는다.

## 한 발화 대조 순서

1. [게스트 입장 요청](../contracts/room/join.request.json)을 [모의 세션](../backend/src/test/java/com/pingpong/api/room/FakeRoomSession.java)에 전달한다. [입장 응답](../contracts/room.entry.response.json)의 방은 `r_7`, 참여자는 `p_1`이다. 퇴장 API와 연결 끊김 확정이 겹치면 한 번만 퇴장한다. 먼저 재접속한 경우 이전 연결의 퇴장 알림은 무시한다.
2. [Redis 형식](api/ai-interface.md#4-redis-spring-boot가-쓰고-워커가-읽음)에 따라 Spring만 [용어집](../contracts/redis/glossary.json)을 `room:r_7:glossary:v1`에 먼저 쓰고 [방 상태](../contracts/redis/state.json)를 `room:r_7:state`에 쓴다. 방 변경 번호 `version=2`와 용어집 번호 `glossary_version=1`은 다르다. 워커는 방 상태가 가리키는 버전만 읽는다. 그 용어집을 읽지 못하면 같은 방에서 마지막으로 정상 조회한 용어를 쓴다. 그것이 없으면 용어 없이 통역한다. 게임이나 맵이 바뀌면 새 용어집을 읽기 전에 앞의 용어부터 뺀다. 형식이 틀린 용어는 그 용어만 뺀다.
3. 워커는 [인식 입력](../contracts/stages/stt.request.json)의 화자 `p_1`과 발화 `u_1`을 유지한다. `p_2`의 수신 언어 `en`으로 번역하고, 화자 `p_1`의 `default_01`을 [합성 요청](../contracts/stages/tts.request.json)에 넣는다. 워커가 넘긴 발화 순번 `sequence=1`을 합성 요청에 담고 재시도 때도 유지한다. 순번 부여와 재생은 이 예시에서 다루지 않는다.
4. 번역 실패나 빈 문장은 합성을 건너뛴다. 복제 실패 시 남은 시간 안에서 기본 음성을 한 번 시도한다. [성공](../contracts/stages/tts.result.json), [시간 초과](../contracts/stages/tts.timeout.json), [실패](../contracts/stages/tts.failed.json)의 시간은 모의 값이다.

## 실제 연동에서 확인할 것

- 모의 세션은 같은 시각의 알림을 중복으로 본다. 실제 [웹훅](api/p0/auth-profile-call.md)의 발생 시각은 초 단위라 같은 초에 끊겼다가 재접속하면 순서를 알 수 없으므로 비교하지 않는다. [복귀 마이그레이션](../backend/src/main/resources/db/migration/V20261228_1632__room_recovery.sql)은 최초 세션 참조, 통화 연결 SID, 변경 번호, 재접속 기한과 복귀 요청 예약 기한을 저장한다. 변경 번호로 이전 연결의 늦은 요청을 구별한다.
- PP-12·14에서 실제 초대 입장 응답의 ID와 모의 예시를 대조한다. 현재 `RoomTokenService.find`는 Redis 토큰을 확인하며 DB의 `isActive`를 호출하지 않는다. 통화 토큰 재발급(R035)은 `RoomRepository.recovery`로 미퇴장 참여자를 잠근 뒤 최신 토큰, 재접속 기한과 동의를 확인한다. 퇴장한 참여자는 Redis에 방 토큰이 남아 있어도 401을 받는다.
- 설정 변경 알림은 상태 저장 뒤에 발행한다. 워커는 알림을 받을 때마다, 알림이 없어도 1초마다 방 상태와 용어집을 다시 읽는다. 사용 중인 발화에는 이전 설정을 유지하고 다음 발화부터 새 설정을 적용한다. 워커가 방 상태를 읽지 못하면 마지막으로 읽은 방 상태로 통역을 계속하되, 그사이 복제 동의가 철회됐을 수 있으므로 다시 읽을 때까지 기본 음성을 쓴다. 방 종료 시 Spring이 상태와 버전별 용어집을 지운다.
- PP-19·20에서 통화 담당과 같은 화자·발화·언어·목소리 ID를 대조하고 실제 합성 실패 시 원음 복구와 퇴장 후 잔여 재생 여부를 확인한다.

## 로컬에서 확인하기

- Docker를 실행한 뒤 `backend`에서 `./gradlew test --tests 'com.pingpong.api.room.*'`을 실행한다. [DB·토큰 통합 시험](../backend/src/test/java/com/pingpong/api/room/RoomSchemaTests.java)은 실서비스와 분리된 PostgreSQL과 Redis에서 동작한다. 토큰 재발급 요청은 같은 방에서 200, 다른 방에서 403, 퇴장 후 토큰을 회수하면 401이어야 한다.
- `ai-worker`에서 `uv run pytest tests/test_room_snapshot.py tests/test_stages.py`를 실행한다. 워커의 읽기 함수에 같은 JSON 파일을 전달한다. 두 서비스가 하나의 실제 방에 접속하는 시험은 따로 진행한다.
