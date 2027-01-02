# 명령과 권한

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="agent"></a>

## 비공개 명령과 대화 기록

[상철](../guide/responsibilities.md#상철) · 설계 중심

- **받음**　[N01 비공개 호출 · 지호](../agreements/README.md#n01)
- **전달**　[N02 권한 조회 · 영민](../agreements/README.md#n02) / [N03 개인 응답 · 소희](../agreements/README.md#n03)
- **합의** [D2 비공개 명령](../features/permissions.md#d2)

명령을 해석하고 기존 기능에 위임한다. 음성 명령 수신 API에 501이 남아 있어 아직 쓸 수 없다. 받아쓴 말이 명령인지는 [워커가 판단해](PP-36.md) 통역에서 빼고 넘긴다. 지금 부르면 처리하지 못했다는 답을 요청자만 듣는다. 명령하는 원음은 팀원에게 들릴 수 있으므로 말한 내용까지 비공개라고 안내하지 않는다. 음량·원음은 개인 설정, 방 코드 조회는 참여 권한, 방 용어 교정은 권한과 명시적 승인이 필요하다. 대화 기록과 외부 봇은 별도 동의와 접근 범위를 검토한다.

**책임과 인계**　상철은 의도·되묻기·취소를 설계한다. 지호의 입력 제어와 영민의 조회·권한 함수를 사용하고 소희와 개인 응답 경로를 맞춘다. 공용 변경의 최종 권한은 서버 A가 검사한다.

**검증**　호출, 확인 대기, 취소, 시간 초과 중 명령과 응답이 타인의 통역음·자막에 노출되지 않아야 한다. 명령하는 원음은 [예외](#d2)다. 취소 후 공용 상태는 유지한다.

[VoiceCommandController.java](../../backend/src/main/java/com/pingpong/api/agent/VoiceCommandController.java) · [AgentController.java](../../backend/src/main/java/com/pingpong/api/agent/AgentController.java) · [BotController.java](../../backend/src/main/java/com/pingpong/api/agent/BotController.java) · [ai-interface.md](../api/ai-interface.md) · [비공개 명령의 합의 지점](#d2)

<a id="d2"></a>

### D2 · 비공개 명령의 시작과 끝

명령하는 원음은 막지 않고, 통역음과 자막에서는 뺍니다. 응답은 요청자만 듣습니다. 2026-12-30에 [합의](../agreements/README.md#history)했고 QA에서 써 본 뒤 다시 정합니다. [들리는 범위](../api/ai-interface.md#voice-command-scope)

아래 흐름은 예시 설계입니다. [워커](../../ai-worker/interpretation/worker.py)에는 아직 명령을 판단하는 단계가 없습니다.

```mermaid
flowchart LR
 A["지호 · 말 받아쓰기"]:::j --> B{"명령인가?"}:::q
 B -->|아니요| X["통역음과 자막"]
 B -->|예| C["상철 · 명령 해석"]:::s
 C --> D["영민 · 권한과 방 코드 확인"]:::y
 D --> E["소희 · 요청자 전용 응답"]:::h
 E --> F["종료 후 대화로 복귀"]
```

**공동 완료 조건**　호출부터 승인·취소·시간 초과까지 다른 사람의 통역음과 자막에 명령과 응답이 섞이지 않습니다. “핑퐁아, 소희 목소리 낮춰. 아, 죽었다”처럼 한 번에 이어 말하면 명령만 빠지고 “아, 죽었다”는 통역음과 자막으로 나갑니다. 취소 시 공용 설정을 유지합니다. 지호와 상철은 명령을 판단하는 위치, 영민과 소희는 권한과 응답 수신자를 확인합니다.

**QA에서 다시 볼 것**　명령하는 말이 원음을 듣는 팀원에게 거슬리는지 확인합니다. 거슬리면 버튼이나 단축키를 누르는 동안 팀에 보내는 마이크를 끄는 방법을 다시 검토합니다.

[AI 인터페이스 9장](../api/ai-interface.md)

<a id="safety"></a>

## 멤버·역할·제재와 권한

[영민](../guide/responsibilities.md#영민) · [기본 역할 API](../api/rest.md#member-admin) · [권한 설계와 검증](../architecture/server-channels.md#pp-102)

- **전달**　[N11 채널 권한 · 상철](../agreements/README.md#n11) / [N12 편집 권한 · 소희](../agreements/README.md#n12) / [N13 제재 기록 · 지호](../agreements/README.md#n13)

서버 멤버와 역할, 채널 권한, 신고 검토, 타임아웃·내보내기·차단을 관리한다. 서버나 채널 작업 전에 대상과 요청자의 권한을 확인한다. 일회성 방의 재입장 제한과 상시 서버의 제재는 적용 기간과 대상이 달라 구분한다.

**기본 역할(PP-102)**　상시 서버의 소유자는 멤버 관리 화면에서 다른 멤버에게 관리자 권한을 부여·회수한다. 관리자는 일반 멤버와 기존 채널을 관리할 수 있지만 다른 관리자를 만들거나 소유자를 변경할 수 없다. 일반 멤버도 목록은 볼 수 있다. 관리자 권한을 회수하면 다음 관리 요청부터 거절한다. 채널·카테고리 생성은 소유자 전용이며 문자 읽기·쓰기, 음성 접속·발언은 별도 판정한다.

**[서버별 역할(PP-103)](../api/rest.md#custom-roles)**　소유자는 역할의 이름·색상·순서를 정하고 다른 멤버에게 여러 역할을 배정할 수 있다. 멤버 관리, 기존 채널 관리, 초대하기, 용어집 관리 권한은 각각 합산한다. 초대하기가 켜진 역할을 맡으면 서버 초대 링크를 만들고 볼 수 있다. 용어집 관리가 켜진 역할을 맡으면 [서버 용어집](PP-94.md)을 저장하고 지울 수 있다. 멤버 관리는 양쪽의 최고 역할을 비교해 하위 대상만 허용한다. 역할 자체의 편집과 배정은 위임하지 않는다. [설계와 검증](../architecture/server-channels.md#pp-103)

**책임과 인계**　영민이 공통 권한 함수를 제공한다. 상철의 서버·에이전트와 소희의 메시지에서 각자 권한 정책을 복제하지 않는다. 음성·번역 필터는 상철, 채팅 규칙은 소희와 대조한다.

**검증**　권한이 회수된 뒤 이전 화면에서 공용 설정을 변경해도 거절해야 한다. 경고·감사 기록에 원문이나 비밀값을 남기지 않는다.

[ServerRoleController.java](../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java) · [ServerMemberController.java](../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java) · [ReportController.java](../../backend/src/main/java/com/pingpong/api/report/ReportController.java) · [rest.md](../api/rest.md)

<a id="safety-audit"></a>

## 발언 경고와 감사 기록

[지호](../guide/responsibilities.md#지호) · 설계 중심

- **받음**　[N13 제재 기록 · 영민](../agreements/README.md#n13)

어떤 조치가 어떤 권한으로 실행됐는지 추적한다. 필터 담당이 판정한 결과와 멤버 제재 결과를 구분하고 필요한 이벤트만 보관하는 설계다. 기록 범위와 보관 기간은 확정 근거가 있어야 한다.

**책임과 인계**　지호는 보안과 감사 기록, 영민은 제재 상태, 소희는 메시지 관리, 상철은 번역 필터를 다룬다. 정해지지 않은 탐지 기준으로 제재를 자동 집행하지 않는다.

**검증**　같은 경고가 중복 전달돼도 중복 제재하지 않는다. 정상적인 게임 지시가 필터 때문에 반대 의미가 되지 않는지 확인한다.

[AuditLogController.java](../../backend/src/main/java/com/pingpong/api/audit/AuditLogController.java) · [AutomodController.java](../../backend/src/main/java/com/pingpong/api/chat/AutomodController.java) · [websocket.md](../api/websocket.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
