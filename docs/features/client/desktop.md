---
owner: 소희
coverage: 설계 중심
---
# 데스크톱과 오버레이

[연결된 책임과 안건](../../generated/dependencies.md#client-desktop)

게임을 벗어나지 않고 상태를 확인하고 단축키로 통화를 조절하는 경로다. 데스크톱 시안과 실제 앱 배포를 구분한다.

## 처리 흐름

단축키·장치 변경을 기존 통화 제어와 연결한다. 오버레이는 방 상태를 다시 만들지 않고 필요한 표시 정보만 받아야 한다.

## 어디까지 바꿀 수 있나

소희는 앱과 창 동작을 주도한다. 음량 함수는 지호, 명령 결과는 상철의 처리 경로를 사용한다. 비공개 명령의 음성 경계는 별도 확인한다.

## 함께 확인할 장면

화면 전환·단축키 반복 입력이 중복 명령으로 실행되지 않는지 확인한다. 오버레이가 닫혀도 통화가 유지되어야 한다.

## 구현과 근거

[DesktopScreen.tsx](../../../frontend/src/features/call/DesktopScreen.tsx) · [OverlayScreen.tsx](../../../frontend/src/features/call/OverlayScreen.tsx) · [SetKeysScreen.tsx](../../../frontend/src/features/settings/SetKeysScreen.tsx) · [wireframe.md](../../wireframe.md)
