# 프론트엔드: 웹

> **목업:** 이 폴더의 코드와 설정, 아래의 도구별 규칙은 확정이 아니다. 담당자가 정하면 이 파일도 함께 고친다.

- 파일은 `src/features/<기능>/` 아래에 둔다. 예: `features/room/ParticipantList.tsx`, `useRoomEvents.ts`, `roomApi.ts`
- 컴포넌트는 표시와 입력, 훅은 구독과 해제, API 모듈은 요청과 응답 변환을 맡는다. `snake_case` 변환은 API·이벤트 모듈에서만 한다.
- 외부 응답은 `unknown`으로 받아 검증한다. `any`나 `as Room`으로 건너뛰지 않는다.
- 통화 연결은 방 세션이 관리한다. 화면을 옮겨도 끊지 않고, 퇴장할 때만 트랙과 구독을 정리한다.
- 서버 주소를 코드에 적지 않는다. `/api`와 `/ws`로 부르면 개발 서버가 API 서버로 넘긴다.
- `VITE_`로 시작하는 환경 변수는 브라우저에 그대로 보인다. 비밀값을 넣지 않는다.
- 아이콘만 있는 버튼에는 `aria-label`, 토글 버튼에는 `aria-pressed`를 붙인다.
- TypeScript는 6.0을 쓴다. `typescript-eslint`가 7을 지원하면 올린다.
