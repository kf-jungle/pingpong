---
owner: 상철
coverage: 설계 중심
---
# 비공개 명령과 대화 기록

[연결된 책임과 안건](../../generated/dependencies.md#agent)

명령을 해석하고 기존 기능에 위임한다. 음성 명령 수신 API에 501이 남아 있어 현재 비공개 입력이 보장된다고 안내할 수 없다.

## 처리 흐름

호출 감지와 입력 분리 후 명령을 해석한다는 설계다. 음량·원음은 개인 설정, 방 코드 조회는 참여 권한, 방 용어 교정은 권한과 명시적 승인이 필요하다. 대화 기록과 외부 봇은 별도 동의와 접근 범위를 검토한다.

## 어디까지 바꿀 수 있나

상철은 의도·되묻기·취소를 설계한다. 지호의 입력 제어와 영민의 조회·권한 함수를 사용하고 소희와 개인 응답 경로를 맞춘다. 공용 변경의 최종 권한은 서버 A가 검사한다.

## 함께 확인할 장면

호출, 확인 대기, 취소, 시간 초과 중 명령과 응답이 타인의 원음·통역음·자막에 노출되지 않아야 한다. 취소 후 공용 상태는 유지한다.

## 구현과 근거

[VoiceCommandController.java](../../../backend/src/main/java/com/pingpong/api/agent/VoiceCommandController.java) · [AgentController.java](../../../backend/src/main/java/com/pingpong/api/agent/AgentController.java) · [BotController.java](../../../backend/src/main/java/com/pingpong/api/agent/BotController.java) · [ai-interface.md](../../api/ai-interface.md) · [process.md](../../guide/process.md)
