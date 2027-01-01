# 03　목소리 등록과 복제

<a id="c1"></a>

## C1 · 미리 듣기와 방 적용은 별개

통화방의 **내 목소리**에서 직접 등록할 때는 예시를 참고하거나 자유롭게 5초 정도 말한 뒤 아래 절차를 따른다. 가입 중 녹음은 없다. [자동 등록](../PP-144.md)을 선택하면 최대 1분 동안 본인 말소리를 누적 3초 모은다. 준비를 마친 다음 발화부터 적용한다. 게스트는 복제를 끄거나 방을 나가면 삭제한다. 회원은 원본을 지우고 목소리 특징만 계정에 저장해 다음 통화에 재사용한다.

```mermaid
sequenceDiagram
 autonumber
 participant U as 화자
 participant A as 소희 · 샘플 API
 participant S as S3
 participant R as 방 상태
 U->>A: POST /voice-samples
 A-->>U: 샘플 ID와 서명 URL
 U->>S: 녹음 직접 PUT
 U->>A: POST /voice-samples/{id}/preview
 A-->>U: 미리 듣기 음성
 Note over U,R: 미리 듣기만으로 복제는 켜지지 않음
 U->>A: 방 토큰으로 PUT participants/me/voice-sample
 A->>A: 소유자·동의·가용성 검사
 A->>R: 선택 샘플과 복제 상태 반영
 R-->>U: 조회 결과와 변경 상태
```

소희가 담당하는 [전용 PUT](../api/voice-sample.md#설정과-보관)에서 복제 설정을 바꿉니다. [R034 설정 초안](../api/p0/auth-profile-call.md#patch-roomsroom_idparticipantsmesettings)은 언어와 통역 설정만 받습니다. 지호가 기존 요청 DTO에 남은 복제 필드를 정리할 때 방 조회와 Redis의 상태 필드는 유지합니다. [통화 설정 PATCH](../../backend/src/main/java/com/pingpong/api/call/RoomCallController.java)는 아직 501을 반환합니다.

<a id="c2"></a>

## C2 · 첫 소리 전후로 달라지는 실패 처리

```mermaid
flowchart TD
 A["지호 · 발화 마감 시간"]:::j --> B["영민 · 합성 요청"]:::y
 B --> C{"소희 · 복제 허용과 준비 확인"}:::h
 C -->|403 · 퇴장 또는 AI 미동의| X["합성·워커 원음 재송출 차단"]:::q
 C -->|409 · 복제만 불가 또는 복제 꺼짐| F["남은 시간 안에 기본음 시도"]:::y
 C -->|가능| D["복제 음성 스트리밍"]:::h
 D -->|첫 조각 전 실패| F
 D -->|첫 조각 전달| G["권한 재확인하며 청자에게 전달"]:::y
 G -->|도중 합성 장애| H["복제 중단 · 원음 허용 확인"]:::j
 G -->|퇴장 또는 AI 동의 철회| X
 G -->|복제만 해제| I["남은 복제 조각 차단"]
 F -->|성공| J["기본음 재생"]
 F -->|실패| H
 H --> K{"이미 원음을 들었는가?"}
 K -->|예| L["중복 송출 생략"]
 K -->|아니오| M["권한과 재생 조건 충족 시 원음"]
```

**권한과 모델 실패를 구분합니다.**　[복제 확인](../api/voice-sample.md)의 403은 409와 다릅니다. 403 이후에 다시 시작한 검사에서 204가 확인돼야 차단이 풀립니다. 이때도 원음 대체는 새 발화부터 가능합니다. 실시간 원음 통화는 그대로 유지합니다.

**음색과 호출 분담**　소희가 발화별 음색과 실패 시 기본음 대체 가능 여부를 정합니다. 영민은 이 결정을 받아 발화 마감 안에서 합성 호출과 재시도를 실행합니다. 실패 신호나 사용자 안내가 바뀔 때 소희·지호와 맞춥니다. 동의 철회는 장애 재시도와 분리합니다.

[재생 구현](../../ai-worker/interpretation/playback.py) · [재생 기준](../tts-playback.md) · 노션 TTS 상세 설계 · 2026-12-29 14:11:58 KST 동기화
