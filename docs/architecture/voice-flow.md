# 실시간 음성 통역 지도

아래 표에서 작업할 단계의 **작업 문서**를 연다. 연결 양쪽이 다르게 이해한 내용은 [입출력과 책임](../agreements/README.md), 변경할지 검토 중인 내용은 [열린 안건](../guide/issues.md)에서 확인한다.

> [코드 bb54348](https://github.com/kf-jungle/pingpong/tree/bb54348)을 기준으로 설계와 구현을 대조했다. 제안은 팀 결정이나 배포 결과와 구분한다.

**12월 29일 역할 조정안**　[서버별 그림](interpretation/architecture.png) · [담당자별 개발 가이드](interpretation/README.md)에서 ⑥ 뒤 영민의 긴급·취소 판별과 ⑨ 직전 소희의 음색 결정을 확인한다. 담당은 새 분담안 기준이며, 코드 링크는 기존 구현을 가리킨다.

## ①~⑫에서 바로 시작하기

A는 방과 설정을 관리하고 B는 LiveKit으로 음성을 전달한다. C는 방의 통역 워커다. 모델은 요청별 결과를 C로 돌려준다.

| 순서 | 전달되는 것 | 작업 문서 | 코드에서 확인할 곳 |
|---|---|---|---|
| ① | 입장 설정과 토큰 | [소희 · 동의](../features/entry.md#onboarding) → [영민 · 방](../features/entry.md#room) ↔ [지호 · 토큰](../features/entry.md#identity) | [방 참여 처리](../../backend/src/main/java/com/pingpong/api/room/PartyRoomService.java) |
| ② | LiveKit 접속 | [지호 · 연결](../features/call.md#call) | [토큰으로 연결](../../frontend/src/features/call/liveCall.ts#L179) |
| ③ | 방별 통역 작업 | [지호 · 워커](../features/speech.md#interpretation) | [방 작업](../../ai-worker/interpretation/worker.py#L650) · [재시작 시 재배정](../../ai-worker/interpretation/dispatch.py#L25) |
| ④ | 화자별 원본 마이크 | [지호 · 말끝 판단](../features/speech.md#interpretation-endpoint) | [원음 구독](../../ai-worker/interpretation/worker.py#L277) |
| ⑤ | 발화 ID와 음성 | [지호 · 발화](../features/speech.md#interpretation-endpoint) → [상철 · 인식](../features/speech.md#interpretation-recognition) | [최종 인식 요청](../../ai-worker/interpretation/worker.py#L413) |
| ⑥ | 확정 원문과 직전 후보 | [상철 · 원문](../features/speech.md#interpretation-recognition) → [지호 · 후보](../features/speech.md#interpretation) → [영민 · 판별](interpretation/01-roles.md#directive) | [STT 기본값](../../ai-worker/interpretation/stages/stt.py) · [직전 발화 찾기](../../ai-worker/interpretation/worker.py#L428) |
| ⑦ | 언어별 번역 요청 | [지호 · 언어 분배](../features/speech.md#interpretation) ↔ [상철 · 용어집](../features/speech.md#glossary) | [언어별 병렬 처리](../../ai-worker/interpretation/worker.py#L461) |
| ⑧ | 목표 언어와 번역문 | [상철 · 번역](../features/speech.md#interpretation-translation) → [지호 · 전달](../features/speech.md#interpretation) | [번역 처리](../../ai-worker/interpretation/stages/translation.py) · [완료 또는 건너뛰기](../../ai-worker/interpretation/worker.py#L490) |
| ⑨ | 번역문과 음색 ID | [소희 · 음색 선택과 대체 결정](../features/voice.md#voice-access) → [영민 · 합성 요청](../features/voice.md#playback-request) | [대상과 요청 구성](../../ai-worker/interpretation/playback.py#L656) |
| ⑩ | 합성한 음성 조각 | [소희 · 모델](../features/voice.md#voice-model) → [영민 · 재생](../features/voice.md#playback) | [복제음 생성](../../ai-worker/interpretation/stages/voice_clone.py#L266) · [음성 모델](../../ai-worker/interpretation/stages/qwen_voice.py) |
| ⑪ | 청자별 순서와 트랙 | [영민 · 재생 큐](../features/voice.md#playback) → [지호 · 송출](../features/call.md#call) | [청자별 재생](../../ai-worker/interpretation/playback.py#L205) · [트랙 발행](../../ai-worker/interpretation/listener_tracks.py) |
| ⑫ | 기기에서 듣는 소리 | [지호 · 청취](../features/call.md#call) ↔ [소희 · 상태 표시](../features/client.md#client) | [트랙 수신과 오디오 연결](../../frontend/src/features/call/liveCall.ts#L143) |

## 설계안과 코드를 대조한 결과

| 설계안에서 읽은 내용 | bb54348에서 확인한 범위 | 다시 볼 장면 |
|---|---|---|
| ⑤⑥ 중간 인식과 말끝 판단 | 워커가 무음과 길이 상한으로 자른 뒤 `is_final=True`로 요청한다. [미완성 문장 판별](../../ai-worker/interpretation/end_of_speech.py)은 해당 호출 경로에 연결되지 않았다. | [말끝 실험 B1](../guide/speech.md#b1)에서 “확킬하지 … 마”를 한 발화로 보존하는지 확인한다. |
| ⑥~⑧ 긴급 지시와 취소 | STT의 두 신호가 기본적으로 거짓이다. 워커에 취소 처리 코드가 있다. 금지 표현과 앞선 지시의 취소는 구분한다. | [B2](../guide/speech.md#b2)에서 다른 화자의 대기열을 유지하는지 확인한다. |
| ⑨⑩ 모의 합성과 실제 모델 | [설정](../../ai-worker/interpretation/config.py)과 실제 모델 호출 경로가 있다. 어떤 모델이 가동 중인지는 배포 환경에서 확인해야 한다. | [C2](../guide/voice.md#c2)에서 첫 조각 전과 후를 나눠 장애를 재현한다. |
| ⑪⑫ 트랙 구성 | 청자와 화자의 조합마다 `interpretation:{listener_id}:{speaker_id}` 트랙이 있다([PP-35](../features/PP-35.md)). 언어별 합성과 개인별 재생·취소를 나눠 본다. | [C3](../guide/recovery.md#c3)에서 P2만 끌 때 P3와 P4가 계속 듣는지 확인한다. |
| 아래쪽 WAIT → COMMIT | 긴 문장을 앞부분부터 번역하는 제안이다. 현재 음성을 조각으로 전달하는 것만으로 원문을 나누어 확정한다고 볼 수 없다. | “가지 … 마”의 앞부분을 보내 의미가 뒤집히지 않도록 한다. |
| 첫 통역음 P50 700ms·P95 1,000ms 이하 | 설계안의 목표치다. [워커 로그](../../ai-worker/interpretation/worker.py#L259)는 송출 함수 호출 직전이다. 기기의 첫 재생은 따로 측정한다. | [D1 · 지연 측정](../features/operations.md#observability)에서 같은 발화와 청자를 대조한다. |

## 통역 중간에 조건이 바뀌면

- **설정·용어집**　발화 시작 때 읽은 버전과 다음 발화에서 바뀌는 버전을 비교한다. [용어 교정](../guide/terms.md)과 [방 상태](../../ai-worker/interpretation/room_state.py)를 본다.
- **동의 철회·퇴장**　이전 발화의 설정만 믿고 복제를 계속하지 않는다. [등록과 소유권](../features/voice.md#voice), [사용 조건](../features/voice.md#voice-access), [남은 조각 정리](../features/voice.md#playback)를 차례로 확인한다.
- **통역 장애**　원음 통화는 유지한다. [재접속과 복구](../guide/recovery.md)에서 중복 원음과 이전 연결의 대기 음성을 확인한다.

팀 노션 통역 상세 설계 · 2026-12-29 14:47:20 KST 동기화 · [시스템 구성](../guide/architecture.md) · [기능 전체](../features/README.md)
