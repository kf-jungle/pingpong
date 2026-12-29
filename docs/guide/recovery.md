# 05　장애와 재접속

<a id="c3"></a>

## C3 · 원음을 한 번만 듣게 하려면

```mermaid
flowchart TD
 A["청자 브라우저 · 화자별 판단"] --> B{"통역 켜짐 + 다른 언어?"}
 B -->|아니오 또는 언어 모름| C["실시간 원음"]
 B -->|예| D{"내 트랙 수신 중이고<br/>해당 언어 실패가 없는가?"}:::j
 D -->|예| E["통역음 · 수신 음량 적용"]:::j
 D -->|아니오| C
 F["영민 · 합성 실패 대체 원음"]:::y --> G{"해당 원음을 이미 들었는가?"}
 C -.-> G
 G -->|예| H["다시 보내지 않음"]
 G -->|아니오| I["권한·시간 조건 확인 후 대체"]
 J["소희 · 소켓 상태 안내"]:::h -.-> K["표시와 실제 소리 대조"]:::q
 E -.-> K
```

[브라우저](../../frontend/src/features/call/liveCall.ts)는 청자별 통역 트랙과 화자별 실패 언어를 확인합니다. 두 청자 중 한 언어만 실패시켰을 때 나머지 청자는 통역을 계속 들어야 합니다. 소켓 표시가 먼저 바뀌어도 별도 재생을 시작하지 않습니다.

<a id="a3"></a>

## A3 · 통화 끊기와 방 나가기

```mermaid
stateDiagram-v2
 [*] --> InRoom : 방 입장
 InRoom --> Calling : LiveKit 연결
 Calling --> InRoom : 통화만 끊기
 Calling --> Waiting : 예상하지 못한 연결 끊김
 Waiting --> Rejoin : 유효 세션으로 복귀 요청
 Rejoin --> InRoom : 방 상태 복원 및 소켓 재인증
 InRoom --> Left : 명시적 퇴장
 Calling --> Left : 방 나가기
 Waiting --> Left : 복귀 기한 만료 후 정리
 Left --> [*]
 state "방 자리 유지" as InRoom
 state "통화 중" as Calling
 state "복귀 대기" as Waiting
 state "기존 참여자 확인" as Rejoin
 state "퇴장 확정" as Left
```

**검증 순서**　통화만 끊고 방장과 자리가 그대로인지 봅니다. 다시 연결한 후 이전 연결의 종료 알림을 늦게 전달합니다. 복귀한 사람이 사라지지 않고 이전 음성이 밀려 나오지 않는지 확인합니다.

[웹훅 처리](../../backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java) · [복귀 서비스](../../backend/src/main/java/com/pingpong/api/room/RoomRecoveryService.java) · [통역음 계약](../api/livekit-audio.md)
