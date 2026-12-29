# T1·T2·T3로 보는 합의와 리뷰 범위

**사전 합의는 무엇을 바꿀지 정하는 일이고, 리뷰는 그 변경이 안전한지 확인하는 일이다.** 이미 정한 규격을 구현하면 T1이어도 같은 결정을 다시 받을 필요가 없다. 반대로 간단한 문구 수정도 동의 범위를 바꾸면 T1이다.

코칭에서 나온 T1 사례는 음성 스트리밍이 끊겨 뒤의 기능이 모두 멈추는 상황이다. 세 등급의 구체적인 기준과 담당자별 예시는 **PingPong 팀 검토안**이다. [네 명의 실제 작업 예시](guide/responsibilities.md)에서 담당과 협의 상대를 찾는다.

| 등급과 판단 기준 | 구현 전에 사람이 정할 것 | AI가 먼저 할 일 | PR에서 사람이 볼 범위 |
|---|---|---|---|
| **T1 · 직접 검토**　핵심 흐름의 연쇄 중단, 인증·권한·동의, 녹음과 개인정보, DB 이전, 복구가 어려운 변경 | 정책이 없거나 바뀌면 권한의 주체·차단 시점·복구 조건을 관련자가 결정한다. 미정인 동작만 보류한다. | 중단이 전파되는 경로와 대체 수단, 저장·전송·삭제를 추적하고 거절·철회·경합·복구 테스트를 준비한다. | 담당자가 실제 중단 범위와 복구 결과, 저장·차단 여부, 되돌릴 방법을 직접 검토한다. |
| **T2 · 연동 확인**　영향이 제한된 다른 기능의 입력·출력, 오류 의미, 사용자 흐름이나 순서 변경 | 약속이 달라지면 제공자와 사용자가 변경 전후 결과와 각자 책임만 맞춘다. | 호출부와 영향받는 기능을 찾고 변경 전후 예시, 양쪽 테스트와 실패 분기를 제시한다. | AI가 짚은 경계에서 성공·실패·호환성을 집중 확인한다. |
| **T3 · 결과 확인**　의미가 같은 문구·스타일, 비민감 로그, 문서·테스트 보강 | 기존 동작과 책임이 그대로면 별도 설계 협의 없이 진행한다. | 수정과 회귀 검사를 하고 동작이 유지된 근거를 제시한다. | 변경 의도와 검사 결과를 짧게 확인한다. |

## 언제 누구에게 물을까?

1. 변경 전후를 한 문장으로 비교한다. **실패하면 어디까지 멈추는가?** 형식이 같아도 원음이 끊기거나 대체 경로 없이 인식부터 재생까지 멈추면 T1이다. T1 위험이 없고 특정 언어 실패 표시처럼 전달 결과가 달라지면 T2다. 외부 동작과 안전성이 유지된다는 근거가 있을 때만 T3다. 범위가 불명확하면 관련자와 실패 상황부터 재현한다. 여러 등급이 섞인 PR은 가장 높은 위험을 기준으로 삼는다.
2. [이미 정해진 기준](decisions/README.md)으로 해결되면 적용한다. 합의가 필요하면 [연결 표](agreements/README.md)의 해당 구간에서 **누가 무엇을 보내고, 누가 어떤 결과를 보장하는지**만 확인한다. 새 회의는 필수가 아니다. 구체적인 제안에 관련자가 명시적으로 동의하면 근거를 원본에 연결한다. 답이 없으면 미정으로 둔다.
3. **모든 등급에 [기존 승인 규칙](../CONTRIBUTING.md#승인)이 적용된다.** 전체 PR을 읽는 팀원 1명의 승인이 필요하다. 인증·DB·입출력 형식 변경은 영향받는 담당자의 승인을 받는다. 위험 변경과 공용 컴포넌트 변경은 먼저 알린다. 대화로 정한 설계나 AI 검사는 PR 승인을 대신하지 않는다.

**예시**　소희가 합성 버퍼를 조정해도 연쇄 중단 위험 없이 출력 규격과 실제 재생 동작이 같으면 T3다. 조각 순서·실패 신호가 달라지면 영민과 T2로 확인한다. 철회한 녹음이 재생될 수 있으면 지호·영민과 T1로 차단 경로를 검토한다.

## 리뷰 요청 전에

1. 작성자가 이슈의 필수 요구사항과 완료 조건을 짚어 준다. AI가 `main`과의 차이 전체를 읽고 **재현 조건 → 영향 → 근거 파일과 테스트** 순으로 지적한다. 근거가 부족하면 미확인으로 표시한다. 버그·보안 문제·입출력 불일치와 완료 조건 위반은 고친다. 수정 후 한 번 더 리뷰할 때는 수정 경로, 그 결과를 쓰는 쪽과 관련 회귀 테스트에 집중한다. **필수 문제가 해결되고 사소한 제안만 남으면 종료한다.** 필수 동작을 검증할 수 없으면 사람이 확인할 항목으로 남기고 통과로 처리하지 않는다.
2. 작성자는 지적을 검토하고 채택하지 않은 이유를 한 줄씩 남긴다. AI가 [기존 PR 양식](../.github/pull_request_template.md)에 사용자 변화, 영향받는 사람별 확인 지점, 실행한 검사와 남은 위험을 요약한다. 이슈나 결정 원문은 링크한다.
3. 팀원이 전체 PR을 읽고 승인한다. 영향받는 담당자를 본문에 태그하고 바뀐 경계만 직접 논의한다. 필수 승인 대상 외에 연결된 사람 전부에게 전체 리뷰를 중복 요청하지 않는다. AI는 작성자 체크나 승인, 리뷰 대화 해결을 대신하지 않는다.

## 실제로 확인하는 예

- **DM 메시지**　재전송과 소켓 수신이 겹쳐도 메시지가 한 번만 보이는지 확인한다. 번역 실패가 전송 실패로 표시된다면 번역과 전송의 결과를 분리해서 추적한다.
- **녹음 삭제**　합성용 테스트 데이터로 입력 → 업로드 → DB 참조 → 캐시 → 로그와 백업 경로를 따라간다. 사용 중단과 실제 삭제 완료를 구분한다. 실데이터, 서명 URL, 토큰은 공유하지 않는다. 확인할 수 없던 저장소나 미정인 보관 정책을 명시한다.
- **원음 복구**　워커 로그로 송출을 확인한 뒤 두 기기에서 실제 청취와 중복 재생을 확인한다. 테스트하지 못한 기기는 PR에 남긴다.

<details>
<summary>통역 변경 시 영향받는 경로와 최초 검토 근거</summary>

```mermaid
flowchart TD
  A["소희 · 언어와 동의"] -->|A1| B["영민 · 입장과 참여자 저장"]
  B -->|A2| C["지호 · 토큰과 LiveKit"]
  B -->|방 상태| S["소희 · 방 소켓"]
  C -->|A3 연결 상태| B
  C --> V["지호 · 발화 구간과 ID"]
  V -->|B1| T["상철 · 음성 인식과 번역"]
  G["상철 · 방 용어집"] -->|B3 발화 시작 시점| T
  G -.->|갱신 알림| S
  T -->|B2 번역문과 취소 신호| W["지호 · 워커 흐름"]
  W --> P["영민 · 합성 요청과 재생 순서"]
  M["소희 · 모델과 복제 권한"] -->|C2| P
  P --> L["지호 · 청자별 트랙과 원음 전환"]
  L --> D["청자 기기"]
  W -.->|C3 통역 실패| L
```

[검토한 코드 bb54348](https://github.com/kf-jungle/pingpong/tree/bb54348d2c60450c8269e14b6568c1a00a050c81)의 참조 위치다. 아래 링크는 당시 분석을 재현하기 위한 기록이다. 새 작업은 [기능별 현재 경로](features/README.md)와 [안건](guide/issues.md)을 따른다.

- A1　[RoomRepository](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/room/RoomRepository.java) · [RoomParticipation](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/room/RoomParticipation.java) · [VoiceSampleService](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/voice/VoiceSampleService.java) · [RoomCallStateService](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/room/RoomCallStateService.java) · [동의 동기화](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/consent/RoomConsentSync.java) · [목소리 동기화](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/voice/RoomVoiceSync.java)
- A2　[브라우저 소켓](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/frontend/src/features/room/roomSocket.ts) · [서버 핸들러](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/websocket/RoomWebSocketHandler.java) · [인증 명세](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/websocket-auth.md) · [이벤트 연동표](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api-integration.md) · [화면 수신부](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/frontend/src/features/room/roomSession.ts)
- A3　[실제 웹훅](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java) · [연결 끊김 처리](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/room/RoomPresence.java) · [복귀 규칙](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/room-entry.md) · [복귀 서비스](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/room/RoomRecoveryService.java)
- B1　[워커](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/worker.py) · [미완성 문장 판별 함수](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/end_of_speech.py) · [합성음 조각 전송](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/stages/qwen_voice.py)
- B2　[STT](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/stages/stt.py) · [번역](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/stages/translation.py) · [재생기](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/playback.py) · [STT·번역 규칙](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/stt-translation.md) · [현재 재생 규칙](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/tts-playback.md)
- B3　[용어 등록](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/glossary/RoomGlossaryController.java)
- C1　[설정 R034 초안](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/p0/auth-profile-call.md) · [목소리 명세](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/voice-sample.md) · [실제 컨트롤러](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java)
- C2　[합성 연결](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/voice_playback.py)
- C3　[브라우저](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/frontend/src/features/call/liveCall.ts) · [LiveKit 형식](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/livekit-audio.md) · [청자 트랙](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/listener_tracks.py)
- D1　[워커 지연 로그](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/latency.py) · [청자 보고 모듈](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/ai-worker/interpretation/playback_report.py) · [MVP QA 가이드](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/qa-mvp.md)
- D2　[AI 인터페이스 9장](https://github.com/kf-jungle/pingpong/blob/bb54348d2c60450c8269e14b6568c1a00a050c81/docs/api/ai-interface.md)

설계 재점검 · 2026-12-29 14:04:06 KST 동기화 · [역할과 출처](guide/responsibilities.md)

</details>
