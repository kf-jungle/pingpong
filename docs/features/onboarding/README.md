---
owner: 소희
coverage: 구현 경로
---
# 동의와 입장 전 설정

[연결된 책임과 안건](../../generated/dependencies.md#onboarding)

참여자가 말할 언어와 들을 언어를 고르고 마이크를 확인한다. AI 처리 동의와 목소리 등록 동의를 분리한다.

## 처리 흐름

필수 약관과 AI 처리 동의를 검사한다. 샘플 사용·대화 기록은 선택이다. 설정을 입장 요청에 넘기고 기존 입장자의 동의 변경은 별도 경로로 보낸다.

## 어디까지 바꿀 수 있나

소희가 마이크 테스트와 설정 안내를 주도한다. 방 정원·입장 저장은 영민에게 맡긴다. 동의 철회가 진행 중 합성에 미치는 영향은 [복제 권한](../voice/access.md)에서 본다.

## 함께 확인할 장면

샘플을 건너뛰어도 기본음으로 입장한다. 필수 AI 동의가 빠졌을 때는 입장이 거절되어야 한다. 통화 중 필수 동의 해제 정책은 입장 조건과 분리해 확인한다.

## 구현과 근거

[useMicrophone.ts](../../../frontend/src/features/onboarding/useMicrophone.ts) · [consent.ts](../../../frontend/src/features/onboarding/consent.ts) · [RoomConsentService.java](../../../backend/src/main/java/com/pingpong/api/consent/RoomConsentService.java) · [EntryConsentTests.java](../../../backend/src/test/java/com/pingpong/api/room/EntryConsentTests.java) · [README.md](../../api/README.md)
