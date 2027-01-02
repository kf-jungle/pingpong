# 서버와 메시지

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="server"></a>

## 상시 서버와 채널

[상철](../guide/responsibilities.md#상철) · 설계 중심

- **받음**　[N11 채널 권한 · 영민](../agreements/README.md#n11)
- **전달**　[N04 방 입장 · 영민](../agreements/README.md#n04) / [N05 채널 ID · 소희](../agreements/README.md#n05)

카테고리·채널·서버 초대·탐색을 관리한다. 서버 초대만으로 파티방 입장을 확정하지 않는다. 텍스트 채널은 메시지를 담을 채널을 제공한다. 음성 채널은 기존 방 입장 절차를 사용한다. 서버 만들기와 목록, 카테고리·채널 만들기는 동작한다. 한 카테고리에 글과 음성 채널을 함께 둘 수 있다. 서버 멤버는 음성방에서 파티를 모집하고 같은 방에 참여한다. 서버 초대, 수정·삭제는 아직 501이다.

**책임과 인계**　상철이 채널 구성과 서버 탐색을 설계한다. 멤버 권한 검사와 방 입장은 영민, 메시지 전송은 소희, 통화 토큰은 지호의 경로를 사용한다.

**검증**　읽기 전용 채널에는 멤버가 쓰지 못한다. 채널 권한을 잃은 뒤 기존 초대만으로 음성 채널에 들어가지 못한다.

**저장 구조**　[마이그레이션](../../backend/src/main/resources/db/migration/V20261229_1710__create_server_channels.sql)이 테이블 4개를 만든다. 이 구조 위에 코드를 쓰는 AI에게는 [상세 설계](../architecture/server-channels.md)를 읽힌다.

```mermaid
erDiagram
    servers ||--|{ server_members : "주인도 포함"
    servers ||--o{ channel_categories : ""
    servers |o--o{ channels : "DM은 서버가 없음"
    channel_categories |o--o{ channels : "선택"
```

- 서버 명단은 한 사람에 한 줄이다. 채널마다 명단을 두지 않는다. 서버를 만들 때 주인도 같은 트랜잭션에서 명단에 넣는다. 넣지 않으면 커밋이 실패한다.
- 새 서버의 처음 채널은 [ServerTemplate.java](../../backend/src/main/java/com/pingpong/api/server/ServerTemplate.java)가 정한다. 템플릿은 만들 때 한 번만 쓴다.
- DM은 `server_id`를 비우고 `type`이 `direct`나 `group`인 `channels` 한 줄이다. 메시지는 채널과 DM을 가리지 않고 `channel_id`를 가리킨다.

**접근 확인**　[ChannelAccess.java](../../backend/src/main/java/com/pingpong/api/server/ChannelAccess.java) 한 곳에서 읽기와 쓰기 권한을 확인한다. 역할 이름으로 확인하지 않는다. 서버 주인은 모든 권한을 항상 가지며 역할이나 채널별 설정으로 줄일 수 없다. 별도 설정이 없는 채널에서는 멤버가 읽고 쓰며 공지는 읽기만 한다. 설정이 있으면 [PP-104 채널 권한](permissions.md#pp-104)을 적용한다. 멤버가 아니거나 채널이 없으면 `FORBIDDEN`이다. DM은 참여자만 읽고 쓴다. 1:1은 어느 한쪽이라도 차단하면 읽기만 되고 쓰기는 `CANNOT_MESSAGE`다. 붙이는 예제는 [ChannelAccessTests.java](../../backend/src/test/java/com/pingpong/api/server/ChannelAccessTests.java)의 `messageExample`에 있다.

**적용 순서**　이 테이블을 먼저 병합한다. 아래 세 작업은 서로 기다리지 않는다.

| 이어서 붙일 것 | 담당 | 붙이는 방법 |
|---|---|---|
| 메시지 저장 (PP-41) | 소희 | 메시지 테이블이 `channels(channel_id)`를 참조한다. 읽기와 쓰기 전에 `ChannelAccess.require`를 부른다. |
| DM 참여자 (PP-50) | 지호 | `channels` 한 줄과 참여자 테이블, `ChannelAccess`의 DM 규칙을 넣었다. [설계](dm/design.md) |
| 역할과 채널별 권한 (PP-103, PP-104) | 영민 | 역할은 `server_members` 위에 더한다. 채널별 허용 권한은 `ChannelAccess` 안에서 주인을 통과시킨 다음에 확인한다. 채널에 따로 정한 권한이 있으면 멤버 기본 권한 대신 그것을 쓴다. |

[ServerChannelController.java](../../backend/src/main/java/com/pingpong/api/server/ServerChannelController.java) · [ServerInviteController.java](../../backend/src/main/java/com/pingpong/api/server/ServerInviteController.java) · [glossary-server-translation.md](../api/p0/glossary-server-translation.md)

<a id="social"></a>

## 친구 관계·차단과 DM

[친구 요청과 파티 재초대 설계](friends/design.md) · [DM과 차단 설계](dm/design.md)

[영민](../guide/responsibilities.md#영민) 친구 · [지호](../guide/responsibilities.md#지호) DM·차단

- **전달**　[N06 DM 참여 · 소희](../agreements/README.md#n06) / [N10 통화 초대 · 지호](../agreements/README.md#n10)

친구 요청·응답·삭제, 재초대, 차단, 개인·그룹 DM의 참여 관계를 관리한다. DM 참여자가 확정되면 공통 메시지 전송과 개인 통화가 이 대화방을 참조한다. 차단·숨김·대화방 퇴장을 같은 상태로 두지 않는다. 그룹의 이름·참여자·알림 규칙은 [PP-50 화면 설계](PP-50.md)에 있다.

**책임과 인계**　영민은 친구 관계를, 지호는 DM 참여와 차단을 관리한다. 소희의 메시지 전송, 영민의 친구 요청·파티 초대, 지호의 개인 통화가 같은 차단 검사(`BlockService.canContact`)를 쓴다.

**검증**　차단 뒤 새 초대·메시지·통화 요청이 동일한 정책을 따르는지 확인한다. DM 숨김으로 상대의 기록이 함께 사라지지 않아야 한다.

[FriendController.java](../../backend/src/main/java/com/pingpong/api/friend/FriendController.java) · [BlockController.java](../../backend/src/main/java/com/pingpong/api/friend/BlockController.java) · [DmController.java](../../backend/src/main/java/com/pingpong/api/dm/DmController.java) · [room-friend-dm-file.md](../api/p0/room-friend-dm-file.md)

<a id="messaging"></a>

## 채널과 DM의 공통 메시지

[PP-112 GIF·스티커와 링크 미리보기 설계](../../frontend/src/features/chat/PP-112-design.md)

[소희](../guide/responsibilities.md#소희) · [PP-41 저장·복구 및 시험](../../frontend/src/features/chat/PP-41-design.md) · [PP-60 편집·삭제와 답글 설계](../../frontend/src/features/chat/PP-60-design.md) · [PP-114 알림 정책과 검증](../../frontend/src/features/settings/PP-114-design.md)

- **받음**　[N05 채널 ID · 상철](../agreements/README.md#n05) / [N06 DM 참여 · 지호](../agreements/README.md#n06) / [N08 첨부 파일 · 영민](../agreements/README.md#n08) / [N12 편집 권한 · 영민](../agreements/README.md#n12)
- **전달**　[N07 메시지 번역 · 상철](../agreements/README.md#n07)

PP-60은 [메시지 삭제](../api/p0/consent-voice-message.md#메시지)에서 채널 읽기를 확인하고 [위임 판정](../../backend/src/main/java/com/pingpong/api/member/MessageModeration.java)을 적용한다. 멤버 목록은 표시용이며, 실제 삭제는 서버와 메시지 잠금 안에서 위임과 대상의 최고 역할을 다시 확인한다. 소유자는 [역할 설정](../api/rest.md#custom-roles)에서 메시지 관리를 부여하거나 회수한다.

전송·수정·삭제·답장·스레드·반응·고정·멘션을 한 전송 경로로 설계한다. 메시지 API의 501 응답을 실제 전송으로 세지 않는다. 채널 또는 DM이 대화 공간을 제공한다. 권한 검사를 거쳐 메시지 ID를 발급하고 수신자에게 알린다. 검색·예약·알림·채팅 필터도 같은 식별자를 사용하도록 검토한다.

**책임과 인계**　소희는 공통 메시지와 알림을 맡는다. [파티 초대 DM 연동](../api/general/chat.md#room-invite)에서 친구 초대와 메시지 저장의 경계, 재시도 기준을 확인한다. 영민의 파일 권한을 호출하고 상철의 번역을 표시한다. DM과 채널에서 전송 로직을 각각 만들지 않는다.

**검증**　응답 유실 후 재요청과 실시간 수신이 겹쳐도 한 번만 표시한다. 번역 실패를 원문 전송 실패로 보여주지 않는다.

[MessageController.java](../../backend/src/main/java/com/pingpong/api/chat/MessageController.java) · [MessageReactionController.java](../../backend/src/main/java/com/pingpong/api/chat/MessageReactionController.java) · [NotificationSettingController.java](../../backend/src/main/java/com/pingpong/api/notification/NotificationSettingController.java) · [consent-voice-message.md](../api/p0/consent-voice-message.md)

<a id="messaging-translation"></a>

## 메시지와 초대 문구 번역

[상철](../guide/responsibilities.md#상철) · 설계 중심

- **받음**　[N07 메시지 번역 · 소희](../agreements/README.md#n07)

저장된 메시지 또는 초대 문구를 사용자가 선택한 언어로 바꾼다. 실시간 음성 워커와 처리 경로가 다르다. 메시지 조회 권한과 대상 언어를 확인한 뒤 번역 결과를 원문 메시지와 연결하는 설계다. 초대 문구는 [방 이름과 게임으로 새로 만들고](PP-56-draft.md), 방의 원래 링크는 AI에 보내지 않고 화면이 붙인다.

**책임과 인계**　문맥과 용어 사용은 상철이 결정한다. 원문의 수정·삭제와 표시 상태는 소희, 초대 유효성은 영민이 맡는다.

**검증**　번역을 기다리는 동안 원문이 수정되거나 삭제되면 오래된 결과가 새 원문에 붙지 않아야 한다. 초대 코드의 앞자리 0을 보존한다.

[MessageTranslationController.java](../../backend/src/main/java/com/pingpong/api/translation/MessageTranslationController.java) · [RoomDraftController.java](../../backend/src/main/java/com/pingpong/api/agent/RoomDraftController.java) · [rest.md](../api/rest.md)

<a id="messaging-files"></a>

## 일반 파일 업로드와 접근 권한

[영민](../guide/responsibilities.md#영민) · 설계 중심

- **전달**　[N08 첨부 파일 · 소희](../agreements/README.md#n08) / [N09 프로필 파일 · 지호](../agreements/README.md#n09)

채팅 첨부와 프로필 사진의 공통 업로드 경로를 맡는다. 복제용 음성 샘플은 별도로 관리한다. 일반 파일의 업로드 권한과 조회 권한을 구분한다. 업로드가 끝난 파일을 메시지나 프로필에 연결하고 접근이 제한된 사용자는 다운로드를 거절하는 설계다.

**책임과 인계**　영민은 파일 수명·권한·용량 검사를 관리한다. 소희의 채팅과 지호의 프로필은 파일 식별자를 사용한다. 음성 샘플 접근 권한을 일반 파일로 재사용하지 않는다.

**검증**　첨부가 완료되기 전에 전송을 시도하거나 채널을 나간 뒤 다운로드할 때 허용되지 않은 파일이 노출되지 않아야 한다.

[FileController.java](../../backend/src/main/java/com/pingpong/api/file/FileController.java) · [ProfileController.java](../../backend/src/main/java/com/pingpong/api/profile/ProfileController.java) · [room-friend-dm-file.md](../api/p0/room-friend-dm-file.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
