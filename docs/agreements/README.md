# 입력과 책임을 맞추는 곳

[기능 문서](../features/README.md)에서 반복해서 생기는 연결만 모았다. **양쪽이 맞출 것은 전달하는 값·의미와 누가 처리할지**다. 내부 구현은 각자 결정한다. 상태와 실패 결과가 다른 쪽의 동작을 바꾸면 그 부분만 다시 확인한다.

화살표는 정보를 주고받는 방향이다. 함수의 직접 호출이나 PR 승인 의무를 뜻하지 않는다. 기존 역할표와 코드에서 추린 검토안이며, 확장 기능은 예정된 연결도 포함한다. [열린 안건](../guide/issues.md)과 [기술 명세](../api/README.md)를 함께 본다.

## 입장과 연결

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| E01 | [onboarding](../features/onboarding/README.md) | [room](../features/room/README.md) | 동의·약관 버전·언어 → 입장 요청 | 소희가 설정 UX, 영민이 정원·저장 처리 | [JSON](../../contracts/room/create.request.json) |
| E02 | [room](../features/room/README.md) | [identity](../features/identity/README.md) | 확정한 참여자 → 방·통화 토큰 발급 | 영민이 참여를 확인하고 지호가 토큰 생성 | [JSON](../../contracts/room/tokens.json) |
| E03 | [identity](../features/identity/README.md) | [client](../features/client/README.md) | 토큰 검증 → 소켓 인증 결과 | 인증 전 이벤트 차단, 소희가 재연결 처리 | [JSON](../../contracts/websocket/auth.request.json) |
| E04 | [room/recovery](../features/room/recovery.md) | [client](../features/client/README.md) | 복귀한 세션 → 방 상태 재조회 | 방 복원은 영민, 구독 재개는 소희 | [JSON](../../contracts/room/resume.response.json) |
| E05 | [call](../features/call/README.md) | [room/recovery](../features/room/recovery.md) | 사람의 LiveKit 종료 → 자리 유지·퇴장 판단 | 서명 확인은 지호, 자리 확정은 영민 | [문서](../api/livekit-audio.md) |
| E06 | [room](../features/room/README.md) | [call](../features/call/README.md) | 참여자 ID·발화 언어 → 통화 연결 | 영민의 방 참여와 지호의 미디어 연결을 구분 | [JSON](../../contracts/room/participant.json) |
| E07 | [room](../features/room/README.md) | [interpretation](../features/interpretation/README.md) | 방 버전·참여자 → 발화 시작 시점 설정 | A에서만 쓰고 C가 구독·재조회 | [JSON](../../contracts/redis/state.json) |
| E08 | [room](../features/room/README.md) | [voice/access](../features/voice/access.md) | 참여자·샘플 동의 ↔ 복제 사용 상태 | 동시 수정 시 최종 검사 위치는 검토 중 | [JSON](../../contracts/voice/bind.request.json) |
| E09 | [client/shell](../features/client/shell.md) | [onboarding](../features/onboarding/README.md) | 로그인·초대 진입 → 설정 화면 | 공통 라우팅과 마이크·언어 입력을 구분 | [문서](../guide/entry.md) |

## 한 발화의 처리

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| V01 | [call](../features/call/README.md) | [interpretation/endpoint](../features/interpretation/endpoint.md) | 참여자 ID와 원본 마이크 → 발화 구간 | 통역 트랙 제외, 무음과 길이 상한은 지호 | [문서](../api/livekit-audio.md) |
| V02 | [interpretation/endpoint](../features/interpretation/endpoint.md) | [interpretation/recognition](../features/interpretation/recognition.md) | 발화 ID·PCM·최종 여부 ↔ 인식문 | 말끝은 지호, 인식과 플래그는 상철 | [JSON](../../contracts/stages/stt.request.json) |
| V03 | [interpretation/recognition](../features/interpretation/recognition.md) | [interpretation](../features/interpretation/README.md) | 확정 원문·취소 신호 → 대상 발화 ID | 판별은 상철, 같은 화자의 직전 발화 탐색은 지호 | [JSON](../../contracts/stages/stt.result.json) |
| V04 | [interpretation](../features/interpretation/README.md) | [interpretation/translation](../features/interpretation/translation.md) | 원문·대상 언어 → 번역 요청 | 언어 분배는 지호, 번역 방식은 상철 | [JSON](../../contracts/stages/translation.request.json) |
| V05 | [glossary](../features/glossary/README.md) | [interpretation](../features/interpretation/README.md) | 방 용어집 버전과 항목 → 발화별 고정 | 상철이 버전 변경, 지호가 읽기 시점 유지 | [JSON](../../contracts/redis/glossary.json) |
| V06 | [glossary](../features/glossary/README.md) | [client](../features/client/README.md) | 용어집 갱신 이벤트 → 화면 반영 | 상철이 내용 결정, 소희가 전달 | [JSON](../../contracts/websocket/glossary.updated.json) |
| V07 | [interpretation/translation](../features/interpretation/translation.md) | [playback/request](../features/playback/request.md) | 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 | 상철은 결과 의미, 영민은 요청 구성 | [JSON](../../contracts/stages/translation.result.json) |
| V08 | [voice](../features/voice/README.md) | [voice/access](../features/voice/access.md) | 본인 샘플 ID → 방별 사용 허용 | 미리 듣기와 사용 승인을 분리 | [JSON](../../contracts/voice/check.request.json) |
| V09 | [voice/access](../features/voice/access.md) | [playback/request](../features/playback/request.md) | 허용된 음색·기본음 ID → 합성 요청 | 소희가 권한 확인, 영민이 대상 선택 | [JSON](../../contracts/stages/tts.clone.request.json) |
| V10 | [playback/request](../features/playback/request.md) | [voice/model](../features/voice/model.md) | 요청·마감 ↔ 음성 조각과 실패 신호 | 영민은 호출 예산, 소희는 모델과 조각 생성 | [문서](../api/voice-sample.md) |
| V11 | [voice/model](../features/voice/model.md) | [playback](../features/playback/README.md) | 24 kHz 모노 PCM16·완료·도중 실패 → 재생 큐 | 첫 조각 이후 재합성 금지, 큐 정리는 영민 | [JSON](../../contracts/stages/tts.result.json) |
| V12 | [interpretation](../features/interpretation/README.md) | [playback](../features/playback/README.md) | 발화 번호·취소 대상·대체 원음 → 재생 | 지호가 대상을 정하고 영민이 한 번만 적용 | [문서](../tts-playback.md) |
| V13 | [playback](../features/playback/README.md) | [call](../features/call/README.md) | 청자별 재생 결과 → 전용 트랙 | 영민이 순서, 지호가 트랙과 청취 제어 | [문서](../api/livekit-audio.md) |
| V14 | [interpretation](../features/interpretation/README.md) | [client](../features/client/README.md) | 화자별 통역 상태 → 장애 안내 | 상태 송신과 실제 원음 전환을 구분 | [JSON](../../contracts/websocket/interpretation.status.json) |
| V15 | [voice/access](../features/voice/access.md) | [interpretation](../features/interpretation/README.md) | 복제 사용 가능 여부 → 워커 허용 범위 | 403은 합성·원음 재송출 차단, 409는 복제만 금지 | [JSON](../../contracts/voice/reference.response.json) |
| V16 | [interpretation](../features/interpretation/README.md) | [playback/request](../features/playback/request.md) | 발화 마감 → 합성 가능 시간 | 지호가 전체 마감, 영민이 남은 시간 배분 | [JSON](../../contracts/stages/tts.timeout.json) |
| V17 | [room](../features/room/README.md) | [glossary](../features/glossary/README.md) | 방 키와 버전 ↔ 용어집 갱신 | 영민의 저장 규칙, 상철의 용어 규칙 | [JSON](../../contracts/redis/glossary.json) |
| V18 | [call](../features/call/README.md) | [voice/access](../features/voice/access.md) | 통화 설정과 복제 변경 경로 구분 | 지호가 R034 변경 필드를 정리하고 소희가 전용 PUT을 관리 | [명세](../api/voice-sample.md) |

## 확장 기능과 품질

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| N01 | [call](../features/call/README.md) | [agent](../features/agent/README.md) | 비공개 호출 구간 → 명령 텍스트 | 지호의 음성 분리, 상철의 의도 해석 | [문서](../api/ai-interface.md) |
| N02 | [agent](../features/agent/README.md) | [room](../features/room/README.md) | 방 코드 조회 의도 → 권한 확인된 결과 | 명령에서 방 코드를 새로 생성하지 않음 | [문서](../api/ai-interface.md) |
| N03 | [agent](../features/agent/README.md) | [client](../features/client/README.md) | 승인 요청 및 결과 ↔ 개인 응답 | 상철이 의미, 소희가 전송 경로 확인 | [문서](../api/websocket.md) |
| N04 | [server](../features/server/README.md) | [room](../features/room/README.md) | 상시 음성 채널 → 기존 입장 함수 | 상철이 채널, 영민이 자리 관리 | [문서](../api/rest.md) |
| N05 | [server](../features/server/README.md) | [messaging](../features/messaging/README.md) | 채널 ID → 공통 메시지 | 채널별 전송 로직 중복 방지 | [문서](../api/rest.md) |
| N06 | [social](../features/social/README.md) | [messaging](../features/messaging/README.md) | DM 참여 관계 → 공통 메시지 | 대화방 숨김과 메시지 삭제 구분 | [문서](../api/rest.md) |
| N07 | [messaging](../features/messaging/README.md) | [messaging/translation](../features/messaging/translation.md) | 메시지 ID·목표 언어 ↔ 번역 | 전송과 번역 성공을 따로 처리 | [문서](../api/rest.md) |
| N08 | [messaging/files](../features/messaging/files.md) | [messaging](../features/messaging/README.md) | 일반 파일 식별자 → 첨부 | 샘플·일반 업로드 경로 분리 | [문서](../api/rest.md) |
| N09 | [messaging/files](../features/messaging/files.md) | [identity](../features/identity/README.md) | 일반 업로드 결과 → 프로필 | 파일 접근과 프로필 수정 권한 분리 | [문서](../api/rest.md) |
| N10 | [social](../features/social/README.md) | [call/media](../features/call/media.md) | DM과 차단 상태 → 통화 초대 | 개인 통화 거절은 DM 삭제와 별개 | [문서](../api/rest.md) |
| N11 | [safety](../features/safety/README.md) | [server](../features/server/README.md) | 역할별 권한 → 채널 접근 | 권한 함수는 영민, 채널 규칙은 상철 | [문서](../api/rest.md) |
| N12 | [safety](../features/safety/README.md) | [messaging](../features/messaging/README.md) | 권한 결과 → 편집·삭제 허용 | 화면과 서버 판단의 차이 확인 | [문서](../api/rest.md) |
| N13 | [safety](../features/safety/README.md) | [safety/audit](../features/safety/audit.md) | 적용한 제재 → 감사 기록 | 원문과 토큰 없이 결과 추적 | [문서](../api/rest.md) |
| N14 | [client/desktop](../features/client/desktop.md) | [call](../features/call/README.md) | 단축키 → 개인 음량·원음 제어 | 앱이 통화 상태를 이중 관리하지 않음 | [문서](../api/ai-interface.md) |
| N15 | [playback](../features/playback/README.md) | [observability](../features/observability/README.md) | 송출 순번과 기기 보고 → 별도 지연 값 | 송출·실제 청취를 구분 | [JSON](../../contracts/internal/quality.recorded.json) |
| N16 | [observability/quality](../features/observability/quality.md) | [observability](../features/observability/README.md) | 실패 구분과 표본 → 지연 해석 | 상철의 평가와 지호의 측정 종점 구분 | [문서](../qa-mvp.md) |
| N17 | [observability/deployment](../features/observability/deployment.md) | [observability](../features/observability/README.md) | 배포 커밋과 GPU 환경 → 측정 대상 식별 | 소희의 배포와 지호의 실행 환경을 구분 | [문서](../guide/architecture.md) |
| N18 | [observability/load](../features/observability/load.md) | [observability/quality](../features/observability/quality.md) | 발화·청자 조합 → 평가 조건 | 부하량과 정확도 표본 분리 | [문서](../qa-mvp.md) |
