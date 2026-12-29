---
owner: 영민
coverage: 설계 중심
---
# 멤버·역할·제재와 권한

[연결된 책임과 안건](../../generated/dependencies.md#safety)

서버 멤버와 역할, 채널 권한, 신고 검토, 타임아웃·내보내기·차단을 관리한다.

## 처리 흐름

서버나 채널 작업 전에 대상과 요청자의 권한을 확인한다. 일회성 방의 재입장 제한과 상시 서버의 제재는 적용 기간과 대상이 달라 구분한다.

## 어디까지 바꿀 수 있나

영민이 공통 권한 함수를 제공한다. 상철의 서버·에이전트와 소희의 메시지에서 각자 권한 정책을 복제하지 않는다. 음성·번역 필터는 상철, 채팅 규칙은 소희와 대조한다.

## 함께 확인할 장면

권한이 회수된 뒤 이전 화면에서 공용 설정을 변경해도 거절해야 한다. 경고·감사 기록에 원문이나 비밀값을 남기지 않는다.

## 구현과 근거

[ServerRoleController.java](../../../backend/src/main/java/com/pingpong/api/member/ServerRoleController.java) · [ServerMemberController.java](../../../backend/src/main/java/com/pingpong/api/member/ServerMemberController.java) · [ReportController.java](../../../backend/src/main/java/com/pingpong/api/report/ReportController.java) · [rest.md](../../api/rest.md)
