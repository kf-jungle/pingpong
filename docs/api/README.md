# API 문서

팀 노션의 API 문서를 마크다운으로 옮긴 사본이다. **기준은 팀 노션이다.** 사본과 다르면 노션을 따른다.

옮긴 시각: 2026-12-24 21:10. 모든 문서는 아직 팀 검토 전이다.

## 읽는 순서

| 문서 | 내용 | 노션 마지막 수정 |
|---|---|---|
| [메인 API 명세서](overview.md) | 공통 규칙, 오류 코드, 인증 | 2026-12-24 16:28 |
| [REST API 명세서](rest.md) | 브라우저와 Spring Boot가 주고받는 HTTP API 목록 | 2026-12-24 17:01 |
| [WebSocket 이벤트 명세서](websocket.md) | 브라우저와 Spring Boot가 주고받는 실시간 이벤트 | 2026-12-24 17:27 |
| [AI 인터페이스 명세서](ai-interface.md) | Spring Boot, 통역 워커, LiveKit 사이의 형식 | 2026-12-24 17:55 |
| [P0 요청·응답 초안 (팀 검토 전)](p0/README.md) | P0 API 72개의 공통 규칙, 공통 객체, 확인할 것 | 2026-12-24 16:57 |
| [P0 요청·응답: 로그인·내 정보·통화 (지호, 17개)](p0/auth-profile-call.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:53 |
| [P0 요청·응답: 방·초대·친구·DM·파일 (영민, 24개)](p0/room-friend-dm-file.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:54 |
| [P0 요청·응답: 동의·목소리 샘플·메시지 (소희, 12개)](p0/consent-voice-message.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:55 |
| [P0 요청·응답: 용어집·서버·채널·번역 (상철, 19개)](p0/glossary-server-translation.md) | 담당 API의 요청·응답 필드 | 2026-12-24 16:56 |

노션 사본이 아닌 문서도 하나 있다. [STT·번역 입출력 형식](stt-translation.md)은 워커 안의 STT·번역 함수가 주고받는 형식이며, 팀 확인 중이다.

API를 구현할 때는 `p0/`에서 해당 경로의 요청·응답 필드를 보고, 공통 규칙은 메인 API 명세서를 따른다.

## OpenAPI와 Swagger

REST API를 담당자별 OpenAPI 파일로도 옮겨 두었다. API 서버를 켜고 http://localhost:8080/swagger-ui.html 위쪽 목록에서 담당자를 고른다.

| 파일([`static/openapi/`](../../backend/src/main/resources/static/openapi)) | 담당 | P0 | P1 | P2 | 내부 API |
|---|---|---|---|---|---|
| `auth-profile-call.yaml` | 지호 | 17 | 8 | 3 | 1 |
| `room-friend-dm-file.yaml` | 영민 | 24 | 10 | 10 | - |
| `consent-voice-message.yaml` | 소희 | 12 | 8 | 3 | - |
| `glossary-server-translation.yaml` | 상철 | 19 | 15 | 6 | 1 |
| `common.yaml` | 공통 | 함께 쓰는 객체, 경로 파라미터, 오류 | | | |

- P1과 P2의 담당은 REST API 명세서에 없어서 역할 분담의 기능 목록을 기준으로 나눴다. 필드가 미정이면 경로와 권한만 적었다.
- 목록의 "코드에서 자동 생성 (구현된 API)"은 컨트롤러를 만들면 채워진다. 담당자 명세와 비교해 다른 점을 찾는다.
- WebSocket 이벤트는 OpenAPI로 표현할 수 없어 [WebSocket 이벤트 명세서](websocket.md)를 본다.

## 고칠 때

1. 팀 노션의 원본을 먼저 고친다.
2. 같은 내용을 이 폴더에 반영하고, 문서 위쪽과 이 표의 날짜를 바꾼다.
3. REST API가 바뀌면 담당자의 OpenAPI 파일도 함께 고친다.
4. JSON 예시가 바뀌면 `contracts/`의 예시와 테스트도 함께 고친다.
