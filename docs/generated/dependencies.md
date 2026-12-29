# 기능별 연결과 안건

> [기능](../features/README.md) · [연결](../agreements/README.md) · [안건](../guide/issues.md)에서 자동 생성한 검토안이다. 담당자와 연결은 작업을 찾기 위한 안내다. [갱신 방법](../guide/maintenance.md)

[담당자별 보기](README.md) · [통역 지도](../architecture/voice-flow.md)

## agent

[비공개 명령과 대화 기록](../features/agent/README.md) · [상철](owners/sangcheol.md) · 설계 중심

- **N01 받음** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 비공개 호출 구간 → 명령 텍스트 · 지호의 음성 분리, 상철의 의도 해석 · [문서](../api/ai-interface.md)
- **N02 전달** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 방 코드 조회 의도 → 권한 확인된 결과 · 명령에서 방 코드를 새로 생성하지 않음 · [문서](../api/ai-interface.md)
- **N03 전달** · 소희 · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) · 승인 요청 및 결과 ↔ 개인 응답 · 상철이 의미, 소희가 전송 경로 확인 · [문서](../api/websocket.md)
- [D2 · 공동 합의](../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까?

## call

[LiveKit 연결과 화자별 청취](../features/call/README.md) · [지호](owners/jiho.md) · 구현 경로

- **E05 전달** · 영민 · [방 복귀와 퇴장](../features/room/recovery.md) · 사람의 LiveKit 종료 → 자리 유지·퇴장 판단 · 서명 확인은 지호, 자리 확정은 영민 · [문서](../api/livekit-audio.md)
- **E06 받음** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 참여자 ID·발화 언어 → 통화 연결 · 영민의 방 참여와 지호의 미디어 연결을 구분 · [JSON](../../contracts/room/participant.json)
- **V01 전달** · 지호 · [말끝 판단과 발화 ID](../features/interpretation/endpoint.md) · 참여자 ID와 원본 마이크 → 발화 구간 · 통역 트랙 제외, 무음과 길이 상한은 지호 · [문서](../api/livekit-audio.md)
- **V13 받음** · 영민 · [청자별 재생과 취소](../features/playback/README.md) · 청자별 재생 결과 → 전용 트랙 · 영민이 순서, 지호가 트랙과 청취 제어 · [문서](../api/livekit-audio.md)
- **V18 전달** · 소희 · [복제 권한과 기본 목소리](../features/voice/access.md) · 통화 설정과 복제 변경 경로 구분 · 지호가 R034 변경 필드를 정리하고 소희가 전용 PUT을 관리 · [명세](../api/voice-sample.md)
- **N01 전달** · 상철 · [비공개 명령과 대화 기록](../features/agent/README.md) · 비공개 호출 구간 → 명령 텍스트 · 지호의 음성 분리, 상철의 의도 해석 · [문서](../api/ai-interface.md)
- **N14 받음** · 소희 · [데스크톱과 오버레이](../features/client/desktop.md) · 단축키 → 개인 음량·원음 제어 · 앱이 통화 상태를 이중 관리하지 않음 · [문서](../api/ai-interface.md)
- [D2 · 공동 합의](../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까?
- [A3 · 공동 검증](../guide/recovery.md#a3)　이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가?
- [C3 · 공동 검증](../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가?
- [C1 · 문서 정리](../guide/voice.md#c1)　전용 PUT 기준으로 R034의 복제 변경 예시를 정리했는가?

## call-media

[개인 통화·영상·화면 공유](../features/call/media.md) · [지호](owners/jiho.md) · 설계 중심

- **N10 받음** · 영민 · [친구 관계·차단과 DM](../features/social/README.md) · DM과 차단 상태 → 통화 초대 · 개인 통화 거절은 DM 삭제와 별개 · [문서](../api/rest.md)

## client

[방 소켓과 실시간 이벤트 전달](../features/client/README.md) · [소희](owners/sohee.md) · 일부 연결

- **E03 받음** · 지호 · [게스트와 방 인증](../features/identity/README.md) · 토큰 검증 → 소켓 인증 결과 · 인증 전 이벤트 차단, 소희가 재연결 처리 · [JSON](../../contracts/websocket/auth.request.json)
- **E04 받음** · 영민 · [방 복귀와 퇴장](../features/room/recovery.md) · 복귀한 세션 → 방 상태 재조회 · 방 복원은 영민, 구독 재개는 소희 · [JSON](../../contracts/room/resume.response.json)
- **V06 받음** · 상철 · [용어집 버전과 오역 교정](../features/glossary/README.md) · 용어집 갱신 이벤트 → 화면 반영 · 상철이 내용 결정, 소희가 전달 · [JSON](../../contracts/websocket/glossary.updated.json)
- **V14 받음** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 화자별 통역 상태 → 장애 안내 · 상태 송신과 실제 원음 전환을 구분 · [JSON](../../contracts/websocket/interpretation.status.json)
- **N03 받음** · 상철 · [비공개 명령과 대화 기록](../features/agent/README.md) · 승인 요청 및 결과 ↔ 개인 응답 · 상철이 의미, 소희가 전송 경로 확인 · [문서](../api/websocket.md)
- [B3 · 공동 합의](../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까?
- [D2 · 공동 합의](../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까?
- [A3 · 공동 검증](../guide/recovery.md#a3)　이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가?
- [C3 · 공동 검증](../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가?
- [A2 · 문서 정리](../guide/entry.md#a2)　소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까?

## client-desktop

[데스크톱과 오버레이](../features/client/desktop.md) · [소희](owners/sohee.md) · 설계 중심

- **N14 전달** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 단축키 → 개인 음량·원음 제어 · 앱이 통화 상태를 이중 관리하지 않음 · [문서](../api/ai-interface.md)

## client-shell

[웹 공통 구조와 화면 진입](../features/client/shell.md) · [상철](owners/sangcheol.md) · 일부 연결

- **E09 전달** · 소희 · [동의와 입장 전 설정](../features/onboarding/README.md) · 로그인·초대 진입 → 설정 화면 · 공통 라우팅과 마이크·언어 입력을 구분 · [문서](../guide/entry.md)

## glossary

[용어집 버전과 오역 교정](../features/glossary/README.md) · [상철](owners/sangcheol.md) · 일부 연결

- **V05 전달** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 방 용어집 버전과 항목 → 발화별 고정 · 상철이 버전 변경, 지호가 읽기 시점 유지 · [JSON](../../contracts/redis/glossary.json)
- **V06 전달** · 소희 · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) · 용어집 갱신 이벤트 → 화면 반영 · 상철이 내용 결정, 소희가 전달 · [JSON](../../contracts/websocket/glossary.updated.json)
- **V17 받음** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 방 키와 버전 ↔ 용어집 갱신 · 영민의 저장 규칙, 상철의 용어 규칙 · [JSON](../../contracts/redis/glossary.json)
- [B3 · 공동 합의](../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까?

## identity

[게스트와 방 인증](../features/identity/README.md) · [지호](owners/jiho.md) · 일부 연결

- **E02 받음** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 확정한 참여자 → 방·통화 토큰 발급 · 영민이 참여를 확인하고 지호가 토큰 생성 · [JSON](../../contracts/room/tokens.json)
- **E03 전달** · 소희 · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) · 토큰 검증 → 소켓 인증 결과 · 인증 전 이벤트 차단, 소희가 재연결 처리 · [JSON](../../contracts/websocket/auth.request.json)
- **N09 받음** · 영민 · [일반 파일 업로드와 접근 권한](../features/messaging/files.md) · 일반 업로드 결과 → 프로필 · 파일 접근과 프로필 수정 권한 분리 · [문서](../api/rest.md)
- [A2 · 문서 정리](../guide/entry.md#a2)　소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까?

## interpretation

[워커의 발화와 언어 분배](../features/interpretation/README.md) · [지호](owners/jiho.md) · 구현 경로

- **E07 받음** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 방 버전·참여자 → 발화 시작 시점 설정 · A에서만 쓰고 C가 구독·재조회 · [JSON](../../contracts/redis/state.json)
- **V03 받음** · 상철 · [음성 인식과 지시 판별](../features/interpretation/recognition.md) · 확정 원문·취소 신호 → 대상 발화 ID · 판별은 상철, 같은 화자의 직전 발화 탐색은 지호 · [JSON](../../contracts/stages/stt.result.json)
- **V04 전달** · 상철 · [게임 문맥과 언어별 번역](../features/interpretation/translation.md) · 원문·대상 언어 → 번역 요청 · 언어 분배는 지호, 번역 방식은 상철 · [JSON](../../contracts/stages/translation.request.json)
- **V05 받음** · 상철 · [용어집 버전과 오역 교정](../features/glossary/README.md) · 방 용어집 버전과 항목 → 발화별 고정 · 상철이 버전 변경, 지호가 읽기 시점 유지 · [JSON](../../contracts/redis/glossary.json)
- **V12 전달** · 영민 · [청자별 재생과 취소](../features/playback/README.md) · 발화 번호·취소 대상·대체 원음 → 재생 · 지호가 대상을 정하고 영민이 한 번만 적용 · [문서](../tts-playback.md)
- **V14 전달** · 소희 · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) · 화자별 통역 상태 → 장애 안내 · 상태 송신과 실제 원음 전환을 구분 · [JSON](../../contracts/websocket/interpretation.status.json)
- **V15 받음** · 소희 · [복제 권한과 기본 목소리](../features/voice/access.md) · 복제 사용 가능 여부 → 워커 허용 범위 · 403은 합성·원음 재송출 차단, 409는 복제만 금지 · [JSON](../../contracts/voice/reference.response.json)
- **V16 전달** · 영민 · [합성 요청과 실패 처리](../features/playback/request.md) · 발화 마감 → 합성 가능 시간 · 지호가 전체 마감, 영민이 남은 시간 배분 · [JSON](../../contracts/stages/tts.timeout.json)
- [A1 · 공동 합의](../guide/entry.md#a1)　T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까?
- [B2 · 공동 합의](../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까?
- [B3 · 공동 합의](../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까?
- [C2 · 담당 주도](../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가?
- [C3 · 공동 검증](../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가?

## interpretation-endpoint

[말끝 판단과 발화 ID](../features/interpretation/endpoint.md) · [지호](owners/jiho.md) · 일부 연결

- **V01 받음** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 참여자 ID와 원본 마이크 → 발화 구간 · 통역 트랙 제외, 무음과 길이 상한은 지호 · [문서](../api/livekit-audio.md)
- **V02 전달** · 상철 · [음성 인식과 지시 판별](../features/interpretation/recognition.md) · 발화 ID·PCM·최종 여부 ↔ 인식문 · 말끝은 지호, 인식과 플래그는 상철 · [JSON](../../contracts/stages/stt.request.json)
- [B1 · 담당 주도](../guide/speech.md#b1)　말끝 판단에서 지호가 무음과 대기 시간을 바꿀 때 금지어 누락과 지연은 어떻게 달라지는가?

## interpretation-recognition

[음성 인식과 지시 판별](../features/interpretation/recognition.md) · [상철](owners/sangcheol.md) · 일부 연결

- **V02 받음** · 지호 · [말끝 판단과 발화 ID](../features/interpretation/endpoint.md) · 발화 ID·PCM·최종 여부 ↔ 인식문 · 말끝은 지호, 인식과 플래그는 상철 · [JSON](../../contracts/stages/stt.request.json)
- **V03 전달** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 확정 원문·취소 신호 → 대상 발화 ID · 판별은 상철, 같은 화자의 직전 발화 탐색은 지호 · [JSON](../../contracts/stages/stt.result.json)
- [B2 · 공동 합의](../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까?
- [B1 · 담당 주도](../guide/speech.md#b1)　말끝 판단에서 지호가 무음과 대기 시간을 바꿀 때 금지어 누락과 지연은 어떻게 달라지는가?

## interpretation-translation

[게임 문맥과 언어별 번역](../features/interpretation/translation.md) · [상철](owners/sangcheol.md) · 구현 경로

- **V04 받음** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 원문·대상 언어 → 번역 요청 · 언어 분배는 지호, 번역 방식은 상철 · [JSON](../../contracts/stages/translation.request.json)
- **V07 전달** · 영민 · [합성 요청과 실패 처리](../features/playback/request.md) · 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 · 상철은 결과 의미, 영민은 요청 구성 · [JSON](../../contracts/stages/translation.result.json)
- [B2 · 공동 합의](../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까?

## messaging

[채널과 DM의 공통 메시지](../features/messaging/README.md) · [소희](owners/sohee.md) · 설계 중심

- **N05 받음** · 상철 · [상시 서버와 채널](../features/server/README.md) · 채널 ID → 공통 메시지 · 채널별 전송 로직 중복 방지 · [문서](../api/rest.md)
- **N06 받음** · 영민 · [친구 관계·차단과 DM](../features/social/README.md) · DM 참여 관계 → 공통 메시지 · 대화방 숨김과 메시지 삭제 구분 · [문서](../api/rest.md)
- **N07 전달** · 상철 · [메시지와 초대 문구 번역](../features/messaging/translation.md) · 메시지 ID·목표 언어 ↔ 번역 · 전송과 번역 성공을 따로 처리 · [문서](../api/rest.md)
- **N08 받음** · 영민 · [일반 파일 업로드와 접근 권한](../features/messaging/files.md) · 일반 파일 식별자 → 첨부 · 샘플·일반 업로드 경로 분리 · [문서](../api/rest.md)
- **N12 받음** · 영민 · [멤버·역할·제재와 권한](../features/safety/README.md) · 권한 결과 → 편집·삭제 허용 · 화면과 서버 판단의 차이 확인 · [문서](../api/rest.md)

## messaging-files

[일반 파일 업로드와 접근 권한](../features/messaging/files.md) · [영민](owners/youngmin.md) · 설계 중심

- **N08 전달** · 소희 · [채널과 DM의 공통 메시지](../features/messaging/README.md) · 일반 파일 식별자 → 첨부 · 샘플·일반 업로드 경로 분리 · [문서](../api/rest.md)
- **N09 전달** · 지호 · [게스트와 방 인증](../features/identity/README.md) · 일반 업로드 결과 → 프로필 · 파일 접근과 프로필 수정 권한 분리 · [문서](../api/rest.md)

## messaging-translation

[메시지와 초대 문구 번역](../features/messaging/translation.md) · [상철](owners/sangcheol.md) · 설계 중심

- **N07 받음** · 소희 · [채널과 DM의 공통 메시지](../features/messaging/README.md) · 메시지 ID·목표 언어 ↔ 번역 · 전송과 번역 성공을 따로 처리 · [문서](../api/rest.md)

## observability

[통역 지연과 장애 신호](../features/observability/README.md) · [지호](owners/jiho.md) · 일부 연결

- **N15 받음** · 영민 · [청자별 재생과 취소](../features/playback/README.md) · 송출 순번과 기기 보고 → 별도 지연 값 · 송출·실제 청취를 구분 · [JSON](../../contracts/internal/quality.recorded.json)
- **N16 받음** · 상철 · [통역 정확도와 실패 분류](../features/observability/quality.md) · 실패 구분과 표본 → 지연 해석 · 상철의 평가와 지호의 측정 종점 구분 · [문서](../qa-mvp.md)
- **N17 받음** · 소희 · [배포와 모니터링](../features/observability/deployment.md) · 배포 커밋과 GPU 환경 → 측정 대상 식별 · 소희의 배포와 지호의 실행 환경을 구분 · [문서](../guide/architecture.md)
- [D1 · 공동 검증](../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가?

## observability-deployment

[배포와 모니터링](../features/observability/deployment.md) · [소희](owners/sohee.md) · 구현 경로

- **N17 전달** · 지호 · [통역 지연과 장애 신호](../features/observability/README.md) · 배포 커밋과 GPU 환경 → 측정 대상 식별 · 소희의 배포와 지호의 실행 환경을 구분 · [문서](../guide/architecture.md)
- [D1 · 공동 검증](../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가?

## observability-load

[부하와 사용량 측정](../features/observability/load.md) · [영민](owners/youngmin.md) · 설계 중심

- **N18 전달** · 상철 · [통역 정확도와 실패 분류](../features/observability/quality.md) · 발화·청자 조합 → 평가 조건 · 부하량과 정확도 표본 분리 · [문서](../qa-mvp.md)
- [D1 · 공동 검증](../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가?

## observability-quality

[통역 정확도와 실패 분류](../features/observability/quality.md) · [상철](owners/sangcheol.md) · 일부 연결

- **N16 전달** · 지호 · [통역 지연과 장애 신호](../features/observability/README.md) · 실패 구분과 표본 → 지연 해석 · 상철의 평가와 지호의 측정 종점 구분 · [문서](../qa-mvp.md)
- **N18 받음** · 영민 · [부하와 사용량 측정](../features/observability/load.md) · 발화·청자 조합 → 평가 조건 · 부하량과 정확도 표본 분리 · [문서](../qa-mvp.md)
- [D1 · 공동 검증](../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가?

## onboarding

[동의와 입장 전 설정](../features/onboarding/README.md) · [소희](owners/sohee.md) · 구현 경로

- **E01 전달** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 동의·약관 버전·언어 → 입장 요청 · 소희가 설정 UX, 영민이 정원·저장 처리 · [JSON](../../contracts/room/create.request.json)
- **E09 받음** · 상철 · [웹 공통 구조와 화면 진입](../features/client/shell.md) · 로그인·초대 진입 → 설정 화면 · 공통 라우팅과 마이크·언어 입력을 구분 · [문서](../guide/entry.md)
- [A1 · 공동 합의](../guide/entry.md#a1)　T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까?

## playback

[청자별 재생과 취소](../features/playback/README.md) · [영민](owners/youngmin.md) · 구현 경로

- **V11 받음** · 소희 · [TTS 모델과 음성 조각](../features/voice/model.md) · 24 kHz 모노 PCM16·완료·도중 실패 → 재생 큐 · 첫 조각 이후 재합성 금지, 큐 정리는 영민 · [JSON](../../contracts/stages/tts.result.json)
- **V12 받음** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 발화 번호·취소 대상·대체 원음 → 재생 · 지호가 대상을 정하고 영민이 한 번만 적용 · [문서](../tts-playback.md)
- **V13 전달** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 청자별 재생 결과 → 전용 트랙 · 영민이 순서, 지호가 트랙과 청취 제어 · [문서](../api/livekit-audio.md)
- **N15 전달** · 지호 · [통역 지연과 장애 신호](../features/observability/README.md) · 송출 순번과 기기 보고 → 별도 지연 값 · 송출·실제 청취를 구분 · [JSON](../../contracts/internal/quality.recorded.json)
- [B2 · 공동 합의](../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까?
- [C2 · 담당 주도](../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가?
- [C3 · 공동 검증](../guide/recovery.md#c3)　원음이 중복되지 않고 실패한 언어만 전환되는가?
- [D1 · 공동 검증](../guide/speech.md#d1)　워커 송출과 기기 첫 재생을 분리해 측정했는가?

## playback-request

[합성 요청과 실패 처리](../features/playback/request.md) · [영민](owners/youngmin.md) · 구현 경로

- **V07 받음** · 상철 · [게임 문맥과 언어별 번역](../features/interpretation/translation.md) · 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 · 상철은 결과 의미, 영민은 요청 구성 · [JSON](../../contracts/stages/translation.result.json)
- **V09 받음** · 소희 · [복제 권한과 기본 목소리](../features/voice/access.md) · 허용된 음색·기본음 ID → 합성 요청 · 소희가 권한 확인, 영민이 대상 선택 · [JSON](../../contracts/stages/tts.clone.request.json)
- **V10 전달** · 소희 · [TTS 모델과 음성 조각](../features/voice/model.md) · 요청·마감 ↔ 음성 조각과 실패 신호 · 영민은 호출 예산, 소희는 모델과 조각 생성 · [문서](../api/voice-sample.md)
- **V16 받음** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 발화 마감 → 합성 가능 시간 · 지호가 전체 마감, 영민이 남은 시간 배분 · [JSON](../../contracts/stages/tts.timeout.json)
- [B2 · 공동 합의](../guide/speech.md#b2)　T2 · 긴급과 취소는 누가 감지하고 재생 중인 말까지 끊을까?
- [C2 · 담당 주도](../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가?

## room

[파티방 생성과 참여자 관리](../features/room/README.md) · [영민](owners/youngmin.md) · 일부 연결

- **E01 받음** · 소희 · [동의와 입장 전 설정](../features/onboarding/README.md) · 동의·약관 버전·언어 → 입장 요청 · 소희가 설정 UX, 영민이 정원·저장 처리 · [JSON](../../contracts/room/create.request.json)
- **E02 전달** · 지호 · [게스트와 방 인증](../features/identity/README.md) · 확정한 참여자 → 방·통화 토큰 발급 · 영민이 참여를 확인하고 지호가 토큰 생성 · [JSON](../../contracts/room/tokens.json)
- **E06 전달** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 참여자 ID·발화 언어 → 통화 연결 · 영민의 방 참여와 지호의 미디어 연결을 구분 · [JSON](../../contracts/room/participant.json)
- **E07 전달** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 방 버전·참여자 → 발화 시작 시점 설정 · A에서만 쓰고 C가 구독·재조회 · [JSON](../../contracts/redis/state.json)
- **E08 전달** · 소희 · [복제 권한과 기본 목소리](../features/voice/access.md) · 참여자·샘플 동의 ↔ 복제 사용 상태 · 동시 수정 시 최종 검사 위치는 검토 중 · [JSON](../../contracts/voice/bind.request.json)
- **V17 전달** · 상철 · [용어집 버전과 오역 교정](../features/glossary/README.md) · 방 키와 버전 ↔ 용어집 갱신 · 영민의 저장 규칙, 상철의 용어 규칙 · [JSON](../../contracts/redis/glossary.json)
- **N02 받음** · 상철 · [비공개 명령과 대화 기록](../features/agent/README.md) · 방 코드 조회 의도 → 권한 확인된 결과 · 명령에서 방 코드를 새로 생성하지 않음 · [문서](../api/ai-interface.md)
- **N04 받음** · 상철 · [상시 서버와 채널](../features/server/README.md) · 상시 음성 채널 → 기존 입장 함수 · 상철이 채널, 영민이 자리 관리 · [문서](../api/rest.md)
- [A1 · 공동 합의](../guide/entry.md#a1)　T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까?
- [B3 · 공동 합의](../guide/terms.md#b3)　T2 · 저장한 용어가 아직 워커에 없으면 무엇을 표시할까?
- [D2 · 공동 합의](../guide/process.md#d2)　T1 · 비공개 명령의 첫 음절부터 팀 송출을 어디서 막을까?
- [A2 · 문서 정리](../guide/entry.md#a2)　소켓 첫 메시지 인증과 기존 제안의 차이를 어떻게 기록할까?

## room-recovery

[방 복귀와 퇴장](../features/room/recovery.md) · [영민](owners/youngmin.md) · 구현 경로

- **E04 전달** · 소희 · [방 소켓과 실시간 이벤트 전달](../features/client/README.md) · 복귀한 세션 → 방 상태 재조회 · 방 복원은 영민, 구독 재개는 소희 · [JSON](../../contracts/room/resume.response.json)
- **E05 받음** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 사람의 LiveKit 종료 → 자리 유지·퇴장 판단 · 서명 확인은 지호, 자리 확정은 영민 · [문서](../api/livekit-audio.md)
- [A3 · 공동 검증](../guide/recovery.md#a3)　이전 연결의 종료 알림이 새로 복귀한 사람을 지우지 않는가?

## safety

[멤버·역할·제재와 권한](../features/safety/README.md) · [영민](owners/youngmin.md) · 설계 중심

- **N11 전달** · 상철 · [상시 서버와 채널](../features/server/README.md) · 역할별 권한 → 채널 접근 · 권한 함수는 영민, 채널 규칙은 상철 · [문서](../api/rest.md)
- **N12 전달** · 소희 · [채널과 DM의 공통 메시지](../features/messaging/README.md) · 권한 결과 → 편집·삭제 허용 · 화면과 서버 판단의 차이 확인 · [문서](../api/rest.md)
- **N13 전달** · 지호 · [발언 경고와 감사 기록](../features/safety/audit.md) · 적용한 제재 → 감사 기록 · 원문과 토큰 없이 결과 추적 · [문서](../api/rest.md)

## safety-audit

[발언 경고와 감사 기록](../features/safety/audit.md) · [지호](owners/jiho.md) · 설계 중심

- **N13 받음** · 영민 · [멤버·역할·제재와 권한](../features/safety/README.md) · 적용한 제재 → 감사 기록 · 원문과 토큰 없이 결과 추적 · [문서](../api/rest.md)

## server

[상시 서버와 채널](../features/server/README.md) · [상철](owners/sangcheol.md) · 설계 중심

- **N04 전달** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 상시 음성 채널 → 기존 입장 함수 · 상철이 채널, 영민이 자리 관리 · [문서](../api/rest.md)
- **N05 전달** · 소희 · [채널과 DM의 공통 메시지](../features/messaging/README.md) · 채널 ID → 공통 메시지 · 채널별 전송 로직 중복 방지 · [문서](../api/rest.md)
- **N11 받음** · 영민 · [멤버·역할·제재와 권한](../features/safety/README.md) · 역할별 권한 → 채널 접근 · 권한 함수는 영민, 채널 규칙은 상철 · [문서](../api/rest.md)

## social

[친구 관계·차단과 DM](../features/social/README.md) · [영민](owners/youngmin.md) · 설계 중심

- **N06 전달** · 소희 · [채널과 DM의 공통 메시지](../features/messaging/README.md) · DM 참여 관계 → 공통 메시지 · 대화방 숨김과 메시지 삭제 구분 · [문서](../api/rest.md)
- **N10 전달** · 지호 · [개인 통화·영상·화면 공유](../features/call/media.md) · DM과 차단 상태 → 통화 초대 · 개인 통화 거절은 DM 삭제와 별개 · [문서](../api/rest.md)

## voice

[목소리 샘플 등록과 삭제](../features/voice/README.md) · [소희](owners/sohee.md) · 구현 경로

- **V08 전달** · 소희 · [복제 권한과 기본 목소리](../features/voice/access.md) · 본인 샘플 ID → 방별 사용 허용 · 미리 듣기와 사용 승인을 분리 · [JSON](../../contracts/voice/check.request.json)

## voice-access

[복제 권한과 기본 목소리](../features/voice/access.md) · [소희](owners/sohee.md) · 구현 경로

- **E08 받음** · 영민 · [파티방 생성과 참여자 관리](../features/room/README.md) · 참여자·샘플 동의 ↔ 복제 사용 상태 · 동시 수정 시 최종 검사 위치는 검토 중 · [JSON](../../contracts/voice/bind.request.json)
- **V08 받음** · 소희 · [목소리 샘플 등록과 삭제](../features/voice/README.md) · 본인 샘플 ID → 방별 사용 허용 · 미리 듣기와 사용 승인을 분리 · [JSON](../../contracts/voice/check.request.json)
- **V09 전달** · 영민 · [합성 요청과 실패 처리](../features/playback/request.md) · 허용된 음색·기본음 ID → 합성 요청 · 소희가 권한 확인, 영민이 대상 선택 · [JSON](../../contracts/stages/tts.clone.request.json)
- **V15 전달** · 지호 · [워커의 발화와 언어 분배](../features/interpretation/README.md) · 복제 사용 가능 여부 → 워커 허용 범위 · 403은 합성·원음 재송출 차단, 409는 복제만 금지 · [JSON](../../contracts/voice/reference.response.json)
- **V18 받음** · 지호 · [LiveKit 연결과 화자별 청취](../features/call/README.md) · 통화 설정과 복제 변경 경로 구분 · 지호가 R034 변경 필드를 정리하고 소희가 전용 PUT을 관리 · [명세](../api/voice-sample.md)
- [A1 · 공동 합의](../guide/entry.md#a1)　T1 · 등록과 철회가 겹치면 어디서 최종 권한을 검사할까?
- [C1 · 문서 정리](../guide/voice.md#c1)　전용 PUT 기준으로 R034의 복제 변경 예시를 정리했는가?

## voice-model

[TTS 모델과 음성 조각](../features/voice/model.md) · [소희](owners/sohee.md) · 구현 경로

- **V10 받음** · 영민 · [합성 요청과 실패 처리](../features/playback/request.md) · 요청·마감 ↔ 음성 조각과 실패 신호 · 영민은 호출 예산, 소희는 모델과 조각 생성 · [문서](../api/voice-sample.md)
- **V11 전달** · 영민 · [청자별 재생과 취소](../features/playback/README.md) · 24 kHz 모노 PCM16·완료·도중 실패 → 재생 큐 · 첫 조각 이후 재합성 금지, 큐 정리는 영민 · [JSON](../../contracts/stages/tts.result.json)
- [C2 · 담당 주도](../guide/voice.md#c2)　영민이 전체 마감 안에서 기본음 재시도 시간을 조절하면 실패율은 어떻게 달라지는가?
