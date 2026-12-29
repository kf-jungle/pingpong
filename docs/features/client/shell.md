---
owner: 상철
coverage: 일부 연결
---
# 웹 공통 구조와 화면 진입

[연결된 책임과 안건](../../generated/dependencies.md#client-shell)

여러 기능이 같은 화면 틀과 라우팅을 사용하도록 연결한다. 개발용 화면과 배포 사용자의 진입 경로를 구분한다.

## 처리 흐름

게스트 화면과 방 화면을 오갈 때 통화 연결을 유지한다. 개인 환경 설정 API는 계정과 맞추고 알림·단축키·데스크톱 동작은 앱 담당과 맞춘다.

## 어디까지 바꿀 수 있나

상철은 공통 화면과 React 구조를 정한다. 영역별 상태를 공용 컴포넌트에서 다시 저장하지 않는다. 로그인·프로필 변경은 지호와 연결한다.

## 함께 확인할 장면

설정 화면으로 이동했다 돌아와도 같은 통화가 유지되고 개발용 참여자가 배포 빌드에 보이지 않아야 한다.

## 구현과 근거

[웹_실행](../../../frontend/README.md) · [CurrentRoom.tsx](../../../frontend/src/features/room/CurrentRoom.tsx) · [AccountSettingController.java](../../../backend/src/main/java/com/pingpong/api/profile/AccountSettingController.java) · [wireframe.md](../../wireframe.md)
