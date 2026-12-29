# 01　방 생성과 입장

방을 만드는 사람과 초대받은 사람은 서로 다른 경로로 게스트 세션을 확보합니다. 초대 정보를 조회한 시점에는 아직 참여자가 아닙니다.

```mermaid
sequenceDiagram
 autonumber
 participant U as 웹 · 소희
 participant A as 인증 · 지호
 participant R as 방 · 영민
 participant D as DB와 Redis
 alt 방 만들기
 U->>A: POST /guest-sessions
 A-->>U: 게스트 세션 쿠키
 U->>R: R022 POST /rooms
 else 초대받기
 U->>R: R025 GET /invites/{code}
 R-->>U: 초대 정보와 유효한 세션
 U->>R: R026 POST /invites/{code}/join
 end
 R->>R: 약관·동의·정원과 request_id 확인
 alt 동의 누락 또는 만석
 R-->>U: 오류 코드와 안내
 else 입장 가능
 R->>D: 참여자 저장 후 방 상태 반영
 R->>A: 방 토큰과 LiveKit 토큰 발급
 R-->>U: 방 ID와 참여자 ID, 토큰
 U->>A: 방 소켓 연결 후 auth
 A->>R: 방 참여 상태 확인
 A-->>U: auth.ok
 U->>R: R024 방 상태 재조회
 end
```

요청 간 책임을 보여주는 그림입니다. DB 반영과 토큰 발급의 세부 트랜잭션 순서는 [방 서비스](../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java)에서 확인합니다.

<a id="a1"></a>

## A1 · 참여자 변경 경합

```mermaid
flowchart LR
 a["영민 · 방 입장"]:::y --> p[("participants")]
 b["소희 · 동의 변경"]:::h --> c{"복제 허용 여부<br/>최종 검사 위치?"}:::q
 d["소희 · 샘플 선택과 삭제"]:::h --> c
 c -->|voice_clone_on| p
 j["지호 · 연결 상태"]:::j --> p
 p --> r["방 상태와 Redis"]
```

**논의할 선택지**　참여자 변경을 모두 공통 함수로 모을지, 각 기능이 필드를 관리하고 복제 허용 규칙만 공유할지 정합니다. 동의 철회와 등록 요청을 동시에 보냈을 때 재입장 후에도 복제가 꺼져 있어야 합니다.

<a id="a2"></a>

## A2 · 소켓 인증

첫 메시지에 방 토큰을 전달하는 코드가 양쪽에 있습니다. 인증 중 퇴장한 사용자는 이벤트를 받지 않아야 합니다. 응답 유실로 재시도할 때는 같은 요청 ID로 참여자가 중복 생성되지 않는지 확인합니다.

[입장 검증 절차](../room-entry.md) · [인증 명세](../api/websocket-auth.md) · [브라우저 소켓](../../frontend/src/features/room/roomSocket.ts)
