---
owner: 지호
coverage: 설계 중심
---
# 발언 경고와 감사 기록

[연결된 책임과 안건](../../generated/dependencies.md#safety-audit)

어떤 조치가 어떤 권한으로 실행됐는지 추적한다.

## 처리 흐름

필터 담당이 판정한 결과와 멤버 제재 결과를 구분하고 필요한 이벤트만 보관하는 설계다. 기록 범위와 보관 기간은 확정 근거가 있어야 한다.

## 어디까지 바꿀 수 있나

지호는 보안과 감사 기록, 영민은 제재 상태, 소희는 메시지 관리, 상철은 번역 필터를 다룬다. 정해지지 않은 탐지 기준으로 제재를 자동 집행하지 않는다.

## 함께 확인할 장면

같은 경고가 중복 전달돼도 중복 제재하지 않는다. 정상적인 게임 지시가 필터 때문에 반대 의미가 되지 않는지 확인한다.

## 구현과 근거

[AuditLogController.java](../../../backend/src/main/java/com/pingpong/api/audit/AuditLogController.java) · [AutomodController.java](../../../backend/src/main/java/com/pingpong/api/chat/AutomodController.java) · [websocket.md](../../api/websocket.md)
