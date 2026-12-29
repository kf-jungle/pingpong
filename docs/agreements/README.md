# 입력과 책임을 맞추는 곳

[기능 문서](../features/README.md)에서 반복해서 생기는 연결만 모았다. **양쪽이 맞출 것은 전달하는 값·의미와 누가 처리할지**다. 내부 구현은 각자 결정한다. 상태와 실패 결과가 다른 쪽의 동작을 바꾸면 그 부분만 다시 확인한다.

화살표는 정보를 주고받는 방향이다. 함수의 직접 호출이나 PR 승인 의무를 뜻하지 않는다. 기존 역할표와 코드에서 추린 검토안이며, 확장 기능은 예정된 연결도 포함한다. [열린 안건](../guide/issues.md)과 [기술 명세](../api/README.md)를 함께 본다.

[기능 간 합의 이력](#history) · [기록 위치 선택](../README.md#record)

## 입장과 연결

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| <a id="e01"></a>E01 | [동의와 입장 전 설정](../features/entry.md#onboarding) | [파티방 생성과 참여자 관리](../features/entry.md#room) | 동의·약관 버전·언어 → 입장 요청 | 소희가 설정 UX, 영민이 정원·저장 처리 | [JSON](../../contracts/room/create.request.json) |
| <a id="e02"></a>E02 | [파티방 생성과 참여자 관리](../features/entry.md#room) | [게스트와 방 인증](../features/entry.md#identity) | 확정한 참여자 → 방·통화 토큰 발급 | 영민이 참여를 확인하고 지호가 토큰 생성 | [JSON](../../contracts/room/tokens.json) |
| <a id="e03"></a>E03 | [게스트와 방 인증](../features/entry.md#identity) | [방 소켓과 실시간 이벤트 전달](../features/client.md#client) | 토큰 검증 → 소켓 인증 결과 | 인증 전 이벤트 차단, 소희가 재연결 처리 | [JSON](../../contracts/websocket/auth.request.json) |
| <a id="e04"></a>E04 | [방 복귀와 퇴장](../features/entry.md#room-recovery) | [방 소켓과 실시간 이벤트 전달](../features/client.md#client) | 복귀한 세션 → 방 상태 재조회 | 방 복원은 영민, 구독 재개는 소희 | [JSON](../../contracts/room/resume.response.json) |
| <a id="e05"></a>E05 | [LiveKit 연결과 화자별 청취](../features/call.md#call) | [방 복귀와 퇴장](../features/entry.md#room-recovery) | 사람의 LiveKit 종료 → 자리 유지·퇴장 판단 | 서명 확인은 지호, 자리 확정은 영민 | [문서](../api/livekit-audio.md) |
| <a id="e06"></a>E06 | [파티방 생성과 참여자 관리](../features/entry.md#room) | [LiveKit 연결과 화자별 청취](../features/call.md#call) | 참여자 ID·발화 언어 → 통화 연결 | 영민의 방 참여와 지호의 미디어 연결을 구분 | [JSON](../../contracts/room/participant.json) |
| <a id="e07"></a>E07 | [파티방 생성과 참여자 관리](../features/entry.md#room) | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | 방 버전·참여자 → 발화 시작 시점 설정 | A에서만 쓰고 C가 구독·재조회 | [JSON](../../contracts/redis/state.json) |
| <a id="e08"></a>E08 | [파티방 생성과 참여자 관리](../features/entry.md#room) | [복제 권한과 기본 목소리](../features/voice.md#voice-access) | 참여자·샘플 동의 ↔ 복제 사용 상태 | 동시 수정 시 최종 검사 위치는 검토 중 | [JSON](../../contracts/voice/bind.request.json) |
| <a id="e09"></a>E09 | [웹 공통 구조와 화면 진입](../features/client.md#client-shell) | [동의와 입장 전 설정](../features/entry.md#onboarding) | 로그인·초대 진입 → 설정 화면 | 공통 라우팅과 마이크·언어 입력을 구분 | [문서](../guide/entry.md) |

## 한 발화의 처리

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| <a id="v01"></a>V01 | [LiveKit 연결과 화자별 청취](../features/call.md#call) | [말끝 판단과 발화 ID](../features/speech.md#interpretation-endpoint) | 참여자 ID와 원본 마이크 → 발화 구간 | 통역 트랙 제외, 무음과 길이 상한은 지호 | [문서](../api/livekit-audio.md) |
| <a id="v02"></a>V02 | [말끝 판단과 발화 ID](../features/speech.md#interpretation-endpoint) | [음성 인식과 지시 판별](../features/speech.md#interpretation-recognition) | 발화 ID·PCM·최종 여부 ↔ 인식문 | 지호가 말끝 판단, 상철이 확정 원문과 발화 ID 반환 | [JSON](../../contracts/stages/stt.request.json) |
| <a id="v03"></a>V03 | [음성 인식과 지시 판별](../features/speech.md#interpretation-recognition) | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | 확정 원문·직전 후보 → 긴급·취소 여부와 대상 ID | 지호가 직전 후보 제공, 영민이 [번역 전에 판별](../architecture/interpretation/05-decisions.md#directives) | [JSON](../../contracts/stages/stt.result.json) |
| <a id="v04"></a>V04 | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | [게임 문맥과 언어별 번역](../features/speech.md#interpretation-translation) | 원문·대상 언어 → 번역 요청 | 지호가 영민의 순위에 따라 분배, 상철이 번역 | [JSON](../../contracts/stages/translation.request.json) |
| <a id="v05"></a>V05 | [용어집 버전과 오역 교정](../features/speech.md#glossary) | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | 방 용어집 버전과 항목 → 발화별 고정 | 상철이 버전 변경, 지호가 읽기 시점 유지 | [JSON](../../contracts/redis/glossary.json) |
| <a id="v06"></a>V06 | [용어집 버전과 오역 교정](../features/speech.md#glossary) | [방 소켓과 실시간 이벤트 전달](../features/client.md#client) | 용어집 갱신 이벤트 → 화면 반영 | 상철이 내용 결정, 소희가 전달 | [JSON](../../contracts/websocket/glossary.updated.json) |
| <a id="v07"></a>V07 | [게임 문맥과 언어별 번역](../features/speech.md#interpretation-translation) | [합성 요청과 실패 처리](../features/voice.md#playback-request) | 목표 언어·번역문·지시 신호 → 워커를 거쳐 합성 요청 | 상철이 두 표시와 금지 의미 유지, 영민이 합성 요청 | [JSON](../../contracts/stages/translation.result.json) |
| <a id="v08"></a>V08 | [목소리 샘플 등록과 삭제](../features/voice.md#voice) | [복제 권한과 기본 목소리](../features/voice.md#voice-access) | 본인 샘플 ID → 방별 사용 허용 | 미리 듣기와 사용 승인을 분리 | [JSON](../../contracts/voice/check.request.json) |
| <a id="v09"></a>V09 | [복제 권한과 기본 목소리](../features/voice.md#voice-access) | [합성 요청과 실패 처리](../features/voice.md#playback-request) | 허용된 음색·기본음 ID → 합성 요청 | 소희가 [발화별 음색과 기본음 대체 여부](../architecture/interpretation/05-decisions.md#voice) 결정, 영민이 적용·재호출 | [JSON](../../contracts/stages/tts.clone.request.json) |
| <a id="v10"></a>V10 | [합성 요청과 실패 처리](../features/voice.md#playback-request) | [TTS 모델과 음성 조각](../features/voice.md#voice-model) | 요청·마감 ↔ 음성 조각과 실패 신호 | 영민은 호출 예산, 소희는 모델과 조각 생성 | [문서](../api/voice-sample.md) |
| <a id="v11"></a>V11 | [TTS 모델과 음성 조각](../features/voice.md#voice-model) | [청자별 재생과 취소](../features/voice.md#playback) | 24 kHz 모노 PCM16·완료·도중 실패 → 재생 큐 | 첫 조각 이후 재합성 금지, 큐 정리는 영민 | [JSON](../../contracts/stages/tts.result.json) |
| <a id="v12"></a>V12 | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | [청자별 재생과 취소](../features/voice.md#playback) | 발화 번호·취소 대상·대체 원음 → 재생 | 지호가 워커에 연결, 영민이 정한 취소 대상에 한 번만 적용 | [문서](../tts-playback.md) |
| <a id="v13"></a>V13 | [청자별 재생과 취소](../features/voice.md#playback) | [LiveKit 연결과 화자별 청취](../features/call.md#call) | 청자별 재생 결과 → 전용 트랙 | 영민이 순서, 지호가 트랙과 청취 제어 | [문서](../api/livekit-audio.md) |
| <a id="v14"></a>V14 | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | [방 소켓과 실시간 이벤트 전달](../features/client.md#client) | 화자별 통역 상태 → 장애 안내 | 상태 송신과 실제 원음 전환을 구분 | [JSON](../../contracts/websocket/interpretation.status.json) |
| <a id="v15"></a>V15 | [복제 권한과 기본 목소리](../features/voice.md#voice-access) | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | 복제 사용 가능 여부 → 워커 허용 범위 | 403은 합성·원음 재송출 차단, 409는 복제만 금지 | [JSON](../../contracts/voice/reference.response.json) |
| <a id="v16"></a>V16 | [워커의 발화와 언어 분배](../features/speech.md#interpretation) | [합성 요청과 실패 처리](../features/voice.md#playback-request) | 발화 마감 → 합성 가능 시간 | 지호가 전체 마감, 영민이 남은 시간 배분 | [JSON](../../contracts/stages/tts.timeout.json) |
| <a id="v17"></a>V17 | [파티방 생성과 참여자 관리](../features/entry.md#room) | [용어집 버전과 오역 교정](../features/speech.md#glossary) | 방 키와 버전 ↔ 용어집 갱신 | 영민의 저장 규칙, 상철의 용어 규칙 | [JSON](../../contracts/redis/glossary.json) |
| <a id="v18"></a>V18 | [LiveKit 연결과 화자별 청취](../features/call.md#call) | [복제 권한과 기본 목소리](../features/voice.md#voice-access) | 통화 설정과 복제 변경 경로 구분 | 지호가 R034 변경 필드를 정리하고 소희가 전용 PUT을 관리 | [명세](../api/voice-sample.md) |

## 확장 기능과 품질

| 키 | 제공 | 사용 | 맞출 입출력 | 각자 맡는 범위 | 예시·근거 |
|---|---|---|---|---|---|
| <a id="n01"></a>N01 | [LiveKit 연결과 화자별 청취](../features/call.md#call) | [비공개 명령과 대화 기록](../features/permissions.md#agent) | 비공개 호출 구간 → 명령 텍스트 | 지호의 음성 분리, 상철의 의도 해석 | [문서](../api/ai-interface.md) |
| <a id="n02"></a>N02 | [비공개 명령과 대화 기록](../features/permissions.md#agent) | [파티방 생성과 참여자 관리](../features/entry.md#room) | 방 코드 조회 의도 → 권한 확인된 결과 | 명령에서 방 코드를 새로 생성하지 않음 | [문서](../api/ai-interface.md) |
| <a id="n03"></a>N03 | [비공개 명령과 대화 기록](../features/permissions.md#agent) | [방 소켓과 실시간 이벤트 전달](../features/client.md#client) | 승인 요청 및 결과 ↔ 개인 응답 | 상철이 의미, 소희가 전송 경로 확인 | [문서](../api/websocket.md) |
| <a id="n04"></a>N04 | [상시 서버와 채널](../features/chat.md#server) | [파티방 생성과 참여자 관리](../features/entry.md#room) | 상시 음성 채널 → 기존 입장 함수 | 상철이 채널, 영민이 자리 관리 | [문서](../api/rest.md) |
| <a id="n05"></a>N05 | [상시 서버와 채널](../features/chat.md#server) | [채널과 DM의 공통 메시지](../features/chat.md#messaging) | 채널 ID → 공통 메시지 | 채널별 전송 로직 중복 방지 | [문서](../api/rest.md) |
| <a id="n06"></a>N06 | [친구 관계·차단과 DM](../features/chat.md#social) | [채널과 DM의 공통 메시지](../features/chat.md#messaging) | DM 참여 관계 → 공통 메시지 | 대화방 숨김과 메시지 삭제 구분 | [문서](../api/rest.md) |
| <a id="n07"></a>N07 | [채널과 DM의 공통 메시지](../features/chat.md#messaging) | [메시지와 초대 문구 번역](../features/chat.md#messaging-translation) | 메시지 ID·목표 언어 ↔ 번역 | 전송과 번역 성공을 따로 처리 | [문서](../api/rest.md) |
| <a id="n08"></a>N08 | [일반 파일 업로드와 접근 권한](../features/chat.md#messaging-files) | [채널과 DM의 공통 메시지](../features/chat.md#messaging) | 일반 파일 식별자 → 첨부 | 샘플·일반 업로드 경로 분리 | [문서](../api/rest.md) |
| <a id="n09"></a>N09 | [일반 파일 업로드와 접근 권한](../features/chat.md#messaging-files) | [게스트와 방 인증](../features/entry.md#identity) | 일반 업로드 결과 → 프로필 | 파일 접근과 프로필 수정 권한 분리 | [문서](../api/rest.md) |
| <a id="n10"></a>N10 | [친구 관계·차단과 DM](../features/chat.md#social) | [개인 통화·영상·화면 공유](../features/call.md#call-media) | DM과 차단 상태 → 통화 초대 | 개인 통화 거절은 DM 삭제와 별개 | [문서](../api/rest.md) |
| <a id="n11"></a>N11 | [멤버·역할·제재와 권한](../features/permissions.md#safety) | [상시 서버와 채널](../features/chat.md#server) | 역할별 권한 → 채널 접근 | 권한 함수는 영민, 채널 규칙은 상철 | [문서](../api/rest.md) |
| <a id="n12"></a>N12 | [멤버·역할·제재와 권한](../features/permissions.md#safety) | [채널과 DM의 공통 메시지](../features/chat.md#messaging) | 권한 결과 → 편집·삭제 허용 | 화면과 서버 판단의 차이 확인 | [문서](../api/rest.md) |
| <a id="n13"></a>N13 | [멤버·역할·제재와 권한](../features/permissions.md#safety) | [발언 경고와 감사 기록](../features/permissions.md#safety-audit) | 적용한 제재 → 감사 기록 | 원문과 토큰 없이 결과 추적 | [문서](../api/rest.md) |
| <a id="n14"></a>N14 | [데스크톱과 오버레이](../features/client.md#client-desktop) | [LiveKit 연결과 화자별 청취](../features/call.md#call) | 단축키 → 개인 음량·원음 제어 | 앱이 통화 상태를 이중 관리하지 않음 | [문서](../api/ai-interface.md) |
| <a id="n15"></a>N15 | [청자별 재생과 취소](../features/voice.md#playback) | [통역 지연과 장애 신호](../features/operations.md#observability) | 송출 순번과 기기 보고 → 별도 지연 값 | 송출·실제 청취를 구분 | [JSON](../../contracts/internal/quality.recorded.json) |
| <a id="n16"></a>N16 | [통역 정확도와 실패 분류](../features/operations.md#observability-quality) | [통역 지연과 장애 신호](../features/operations.md#observability) | 실패 구분과 표본 → 지연 해석 | 상철의 평가와 지호의 측정 종점 구분 | [문서](../qa-mvp.md) |
| <a id="n17"></a>N17 | [배포와 모니터링](../features/operations.md#observability-deployment) | [통역 지연과 장애 신호](../features/operations.md#observability) | 배포 커밋과 GPU 환경 → 측정 대상 식별 | 소희의 배포와 지호의 실행 환경을 구분 | [문서](../guide/architecture.md) |
| <a id="n18"></a>N18 | [부하와 사용량 측정](../features/operations.md#observability-load) | [통역 정확도와 실패 분류](../features/operations.md#observability-quality) | 발화·청자 조합 → 평가 조건 | 부하량과 정확도 표본 분리 | [문서](../qa-mvp.md) |

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 관련 연결 키를 붙인다. 같은 기능 문서 안의 두 기능이라도 주고받는 값이나 실패 처리에 대한 합의는 여기에 남긴다.
