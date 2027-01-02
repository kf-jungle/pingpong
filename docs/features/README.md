# 기능에서 시작하기

<a id="common"></a>

기존 약속 안에서는 AI가 구현·검증한다. 입출력이나 책임이 바뀌면 관련자와 변경점만 맞춘다. 형식이 같아도 핵심 기능이 연쇄 중단될 위험은 [T1](../COLLABORATION.md)이다.

[담당과 인계](../guide/responsibilities.md) · [합의할 질문](../guide/issues.md) · [기능 간 연결](../agreements/README.md)

<a id="records"></a>

**기능 내부 합의 이력**　[방 입장](entry.md#history) · [통화](call.md#history) · [인식·번역](speech.md#history) · [목소리·합성·재생](voice.md#history) · [채팅](chat.md#history) · [명령·권한](permissions.md#history) · [화면·소켓](client.md#history) · [측정·배포](operations.md#history)

**설계와 결정 이력**　[신고 접수 PP-119](reports/design.md) · [Google 로그인 PP-33](login/design.md) · [이메일 로그인 PP-34](login/email.md) · [방 안의 언어·듣기 설정 PP-35](PP-35.md) · [긴급 지시와 취소의 워커 연결 PP-43](PP-43.md) · [DM 통화·프로필 사진·접속 상태 PP-52](PP-52.md) · [용어집 저장과 게임 전환 PP-94](PP-94.md) · [입력창 명령과 관리 명령 PP-96·97](PP-96.md) · [서버 제재 PP-120](server-moderation/design.md) · [화면 언어와 반응·고정 PP-61](PP-61.md) · [외부 통역음 수신 순서 PP-165](solo-receive/design.md)

기능 사이에서 주고받는 값이나 처리 순서는 [공유 이력](../agreements/README.md#history)에 남긴다.

| 사용자 흐름 | 바로 가기 | PRD v1.6 |
|---|---|---|
| [방 만들기와 입장·복귀](entry.md) | [게스트와 방 인증](entry.md#identity) · [동의와 입장 전 설정](entry.md#onboarding) · [파티방 생성과 참여자 관리](entry.md#room) · [방 복귀와 퇴장](entry.md#room-recovery) | 01·02·13 |
| [통화와 화면 공유](call.md) | [LiveKit 연결과 화자별 청취](call.md#call) · [개인 통화·영상·화면 공유](call.md#call-media) | 03·11 |
| [인식과 번역](speech.md) | [워커의 발화와 언어 분배](speech.md#interpretation) · [말끝 판단과 발화 ID](speech.md#interpretation-endpoint) · [음성 인식과 지시 판별](speech.md#interpretation-recognition) · [게임 문맥과 언어별 번역](speech.md#interpretation-translation) · [용어집 버전과 오역 교정](speech.md#glossary) | 04·05 |
| [목소리와 합성·재생](voice.md) | [목소리 샘플 등록과 삭제](voice.md#voice) · [복제 권한과 기본 목소리](voice.md#voice-access) · [TTS 모델과 음성 조각](voice.md#voice-model) · [합성 요청과 실패 처리](voice.md#playback-request) · [청자별 재생과 취소](voice.md#playback) | 04 |
| [서버와 메시지](chat.md) | [상시 서버와 채널](chat.md#server) · [친구 관계·차단과 DM](chat.md#social) · [친구 설계](friends/design.md) · [DM과 차단 설계](dm/design.md) · [채널과 DM의 공통 메시지](chat.md#messaging) · [메시지와 초대 문구 번역](chat.md#messaging-translation) · [일반 파일 업로드와 접근 권한](chat.md#messaging-files) | 07·09·10 |
| [명령과 권한](permissions.md) | [비공개 명령과 대화 기록](permissions.md#agent) · [멤버·역할·제재와 권한](permissions.md#safety) · [발언 경고와 감사 기록](permissions.md#safety-audit) | 06·08·12 |
| [화면과 실시간 상태](client.md) | [웹 공통 구조와 화면 진입](client.md#client-shell) · [방 소켓과 실시간 이벤트 전달](client.md#client) · [데스크톱과 오버레이](client.md#client-desktop) | 14 |
| [측정과 배포](operations.md) | [통역 지연과 장애 신호](operations.md#observability) · [통역 정확도와 실패 분류](operations.md#observability-quality) · [부하와 사용량 측정](operations.md#observability-load) · [배포와 모니터링](operations.md#observability-deployment) | 15 |

역할 분담표 기준의 작업 길잡이다. 2026-12-29 14:47:12 KST 동기화. 세부 담당은 검토안이며 Jira 배정이나 필수 리뷰어 확정과 무관하다. 특히 P1·P2와 화면 분담은 변경 전에 당사자에게 확인한다.

| 표기 | bb54348에서 확인한 범위 |
|---|---|
| 구현 경로 | 실제 처리 코드와 호출 경로를 읽을 수 있다. 배포 검증 여부는 [연동표](../api-integration.md)에서 별도로 본다. |
| 일부 연결 | 구현과 초안이 섞여 있어 해당 문서에 차이를 적었다. |
| 설계 중심 | 주로 기획·시안·API 선언이다. 검증 장면은 앞으로 확인할 조건이다. |
