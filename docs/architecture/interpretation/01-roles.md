# 01 · 역할과 인계 지점

[담당자별 바로가기](README.md#start) · [아키텍처 그림](architecture.png) · [함수별 입출력](#interfaces) · [공통 예시](examples.json)

그림의 ①~⑫를 따라 읽는다. **E·V·N 링크**에서 담당자, 호출 방법, 입력, 결과, 실패 시 조치를 확인한다. 함수 옆의 키를 누르면 [타입·필수 여부·허용값](../../agreements/fields.md)으로 이동한다. **제안**은 새 분담에 필요한 연결이다. 구현된 경로와 차이가 있는 곳은 따로 표시했다.

<a id="join"></a>

### ①~④ 입장 설정과 원음 · 소희 → 영민 → 지호

**① 설정 제출**　[화면 진입 E09](../../agreements/README.md#e09) 후 소희가 [방 생성](../../../contracts/room/create.request.json) 또는 [초대 입장](../../../contracts/room/invite-join.request.json)을 요청한다. 게스트는 생성 전 `POST /guest-sessions`, 초대 시 `GET /invites/{code}`로 세션을 확보한다. [입장 순서](../../guide/entry.md) · [E01](../../agreements/README.md#e01)

- [공개 요청](../../api/rest.md#입장)에는 `nickname`, `speak_lang`, `listen_lang`, `notice_version`, `terms_accepted`, `consents`를 보낸다. 약관과 AI 처리 동의는 필수다. 선택 동의도 키는 필수다. 누락하거나 `null`을 보내면 `422 INVALID_REQUEST`다. `voice_sample: false`면 기본음으로 입장하고 `transcript: false`면 대화 기록을 저장하지 않는다. 샘플은 입장 후 [전용 PUT](#voice)으로 연결한다.
- 영민이 동의·정원·중복 참여를 확인하고 저장한 방·참여자 ID로 지호의 [토큰 함수 E02](../../agreements/README.md#e02)를 부른다. 앱은 두 ID와 `room_token`, `livekit_token`을 받고 방 생성 시 `invite_url`도 받는다. 서버 내부 [joinRoom](../../api/tts-room-functions.md#67-joinroom) 예시는 웹 요청 형식과 구분한다.
- 소희가 [오류 코드](../../api/p0/room-friend-dm-file.md#post-invitescodejoin)에 따라 동의·입력 수정, 만석 또는 만료를 안내한다. 결과를 모를 때 같은 입력으로 재시도하면 [생성](../../../contracts/room/create-retry.request.json)·[초대](../../../contracts/room/invite-join-retry.request.json) 모두 같은 `request_id`를 쓴다. 영민은 본인·입력·참여 상태가 일치하면 기존 참여자의 토큰을 재발급한다.

**②~④ 연결**　소희는 방 토큰으로 [소켓 인증 E03](../../agreements/README.md#e03), 지호는 LiveKit 토큰으로 [통화 연결 E06](../../agreements/README.md#e06)을 진행한다. 지호가 [방별 워커](../../../ai-worker/interpretation/dispatch.py)를 연결하고 영민의 [방 설정 E07](../../agreements/README.md#e07)을 읽어 참여자 ID와 언어를 맞춘다. [마이크 V01](../../agreements/README.md#v01)에는 통역에 동의한 화자의 원본만 넣는다. [워커 재시작](../../api/ai-interface.md#8-장애-시-동작-목표) 때는 원음 통화를 유지하고 방 상태를 다시 읽은 뒤 새 발화부터 처리한다.

<a id="recovery"></a>

**복귀와 퇴장**　[복귀 E04](../../agreements/README.md#e04) 때 영민은 참여자 ID를 유지하고 소희는 새 토큰으로 재구독한다. [연결 종료 E05](../../agreements/README.md#e05)는 재실 확인 신호다. 영민은 상태 조회 실패만으로 퇴장을 확정하지 않는다. 소희는 이전 연결의 이벤트를, 영민은 이전 큐를 폐기한다.

**[퇴장·내보내기](../../api/p0/room-friend-dm-file.md#퇴장과-내보내기)**　영민이 퇴장을 저장한 뒤 지호의 [disconnect](../../api/tts-room-functions.md#65-disconnect)에 방·참여자 ID를 넘긴다. 지호가 토큰을 무효화하고 통화를 끊는다. 실패 시 [연결 해제를 재시도](../../../backend/src/main/java/com/pingpong/api/call/CallConnectionService.java)한다.

<a id="recognition"></a>

### ⑤⑥ 인식과 용어집 · 지호 ↔ 상철

지호는 [V02 인식](../../agreements/README.md#v02)에 음성 구간을 보낸다. 현재 워커는 최종 인식만 요청한다. [중간 인식안](../../api/stt-translation.md#3-결정)에서도 중간 원문은 말끝 판단에 쓰고 확정 원문만 지시 판별에 넘긴다. STT의 `is_urgent`와 `is_cancel`은 모두 `false`다. “확킬하지…”에서 멈췄다가 “마!”를 이을 때 한 발화로 처리되는지는 [B1 검증 대상](../../guide/speech.md#b1)이다.

**용어 교정**　소희가 [미리보기·저장](../../api/p0/glossary-server-translation.md#게임과-용어집)을 요청하면 상철과 영민이 [방 버전 V17](../../agreements/README.md#v17)을 갱신한다. 소희는 [소켓 알림 V06](../../agreements/README.md#v06)으로 화면을 바꾼다. 지호는 [발화별 용어집 V05](../../agreements/README.md#v05)을 다음 발화부터 반영한다. 저장 응답만으로 워커 적용을 확정하지 않는다.

<a id="directive"></a>

### ⑥ → ⑦ 긴급·취소 판별 · 지호 ↔ 영민

**[V03 분담안](../../agreements/README.md#v03)**　[지호의 워커](https://github.com/kf-jungle/pingpong/pull/217#issuecomment-8187307163)가 이번 확정 원문과 같은 방·워커 실행·화자·연결의 직전 인식 성공 발화를 보낸다. 앞말은 원문과 재생 상태를 함께 넘긴다. 청자 한 명이라도 아직 다 듣지 못했다면 `pending=true`다.

**판별**　영민의 [판별 함수](../../../ai-worker/interpretation/directive.py)가 앞말이 지시였는지 판단하고 이번 말의 긴급 여부와 이전 지시 취소 여부를 독립적으로 정한다. 앞말이 지시가 아니거나 모두 들었다면 더 오래된 지시를 찾아 취소하지 않는다. “확킬하지 마!”에서 금지 표현만으로 긴급이나 취소를 확정하지 않는다.

- **정정**　대상이 확실하면 이전 ID만 취소하고 새 지시를 번역한다. [예시](examples.json)에서 `u17`의 정정 대상은 `u15`다. 다른 화자가 사이에 말했더라도 그 사람의 발화는 남는다.
- **취소만 요청**　`cancel_only`는 새 번역·합성 없이 해당 순번을 닫는다. 워커는 앞말을 듣기 시작한 사람이 없을 때만 이렇게 하고, 한 명이라도 들었으면 취소한다는 말을 번역해 들려준다([PP-43](../../features/PP-43.md), 2027-01-02 지호·영민 합의). 앞말을 실시간 원음으로 들은 사람도 센다. 단, 취소도 실시간 원음으로 들은 사람은 세지 않는다. 대상이 없으면 `cancel_target_id`는 `null`이며 기존 발화를 건드리지 않는다.

[현재 워커](../../../ai-worker/interpretation/worker.py)는 번역 전에 [판별 함수](../../../ai-worker/interpretation/directive.py)를 부르고, 말끝이 확인된 뒤에 돌려받은 대상 ID만 취소한다. 재생 중인 말은 명시적인 취소이고 대상이 확실할 때만 끊는다. “취소”라고 하지 않고 “아니야, 진입하지 마”처럼 고쳐 말한 경우도 끊는다.

<a id="translation"></a>

### ⑦⑧ 언어별 번역 · 지호·상철·영민

현재 [워커](../../../ai-worker/interpretation/worker.py)는 [V04 번역](../../agreements/README.md#v04)을 언어별로 바로 요청한다. [지호가 긴급 요청의 대기 시간을 측정](https://github.com/kf-jungle/pingpong/pull/217#issuecomment-8187307163)하고, 실제로 밀릴 때만 영민의 우선순위를 대기 중인 요청에 적용한다. 상철은 원문의 대상·방향·금지 의미와 두 표시를 유지한다. 지호는 [V07 결과](../../agreements/README.md#v07)를 언어별로 영민에게 넘긴다. 영어 P2·P3와 일본어 P4가 들으면 영어·일본어 각 한 건이다. 일본어만 실패해도 영어는 바로 합성으로 간다.

<a id="voice"></a>

### ⑨ 직전 음색과 권한 · 지호·소희·영민

[샘플 등록 V08](../../agreements/README.md#v08) 후 소희가 [동의 변경 E08](../../agreements/README.md#e08)과 [복제 사용 설정 V18](../../agreements/README.md#v18)을 구분한다. 영민이 지호가 읽어 온 방 상태를 바탕으로 소희에게 [발화별 음색 V09](../../agreements/README.md#v09)을 요청한다. 한 발화의 계획을 언어별로 공유해도 철회·퇴장은 즉시 반영한다.

**[실시간 검사 V15](../../agreements/README.md#v15)**　권한 검사는 `/check`, 복제용 등록명 또는 임시 주소는 `/reference`로 받는다. 서버 A가 403을 반환하면 지호가 합성과 버퍼 원음 재송출을 차단한다. 영민은 기본음으로도 재시도하지 않는다. 거절 뒤 시작한 재검사에서 204를 받아도 새 발화부터 허용한다. 409는 복제만 막는다. [검사 시간 초과·연결 실패·401·5xx](../../api/voice-sample.md#통화-중-워커-c--gpu)도 복제 허용으로 해석하지 않는다. 통역 자격이 유효해야 기본음을 쓸 수 있다. 실시간 원음 통화는 유지한다.

<a id="stream"></a>

### ⑨⑩ 합성과 기본음 대체 · 영민 ↔ 소희 · 상철은 전송만

영민이 [V16 마감](../../agreements/README.md#v16) 안에서 [V10 합성](../../agreements/README.md#v10)을 요청한다. 소희가 [V11 음성 조각](../../agreements/README.md#v11)과 결과를 돌려준다. 상철은 [PP-150 초안 #202](https://github.com/kf-jungle/pingpong/pull/202)에서 스트리밍 전송을 연결한다.

**대체는 한 곳에서 한 번만 한다.** [현재 합성 코드](../../../ai-worker/interpretation/stages/voice_clone.py)가 기본음 호출을 포함한다. 기본음 요청에서는 샘플 ID와 녹음 주소를 제외한다. 아래 제안대로 역할을 분리하더라도 이 경로 위에서 영민이 한 번 더 재호출하면 안 된다. [첫 PCM 전달 전후의 실패 처리 C2](../../guide/voice.md#c2)

<a id="playback"></a>

### ⑪⑫ 재생과 취소 · 지호 ↔ 영민

지호는 발화 시작 때의 모든 청취 언어에 대해 순번마다 [제출·생략 V12](../../agreements/README.md#v12) 중 하나만 선택한다. 영민은 청자별 순서를 정하고 지호가 [전용 트랙 V13](../../agreements/README.md#v13)에 연결한다. [예시](examples.json)처럼 P2만 통역을 꺼도 P3·P4는 계속 듣는다. 긴급 표시는 대기 순서에만 적용하는 안이며 재생 중인 음성을 자동으로 끊지 않는다.

**원음 대체**　인식·번역 실패는 지호가 `skip`에, 합성 실패에 대비한 원음은 `submit`에 미리 넣는다. 영민이 [원음 허용 조건](../../api/tts-room-functions.md#43-skip)과 마감, 이미 들었는지 확인해 같은 차례에 최대 한 번만 재생한다. 취소·비공개 명령·권한 거부에는 원음을 넣지 않는다.

<a id="quality"></a>

**장애와 측정**　지호가 [장애·복구 V14](../../agreements/README.md#v14)를 알리면 소희가 상태를 표시한다. [원음 전환 C3](../../guide/recovery.md#c3)은 지호가 처리한다. 워커가 서버 A로 보낸 [이벤트 일괄 요청](../../api/ai-interface.md#post-internalai-events)이 422·501이면 지호가 개별 전송 후 같은 오류가 남은 건만 버린다. 응답 유실은 같은 `event_id`로 재시도한다. [현재 수신 코드](../../../backend/src/main/java/com/pingpong/api/call/AiEventController.java)는 `interpretation.status`와 `quality.recorded`를 처리하고 `voice_clone.status`가 섞인 묶음은 통째로 거절한다.

서버 송출과 기기 첫 재생은 별도로 측정한다. `quality.recorded`에 음성이나 대화문을 넣지 않는다.

[첫 재생 N15](../../agreements/README.md#n15) · [실패 분류 N16](../../agreements/README.md#n16) · [배포·GPU 환경 N17](../../agreements/README.md#n17) · [부하 조건 N18](../../agreements/README.md#n18)

<a id="interfaces"></a>

## 서로 호출하는 함수

**제안**이 붙은 이름과 실패 시 조치는 새 분담을 위한 서버 C 내부 연결안이다. `directive`와 `voice_plan`은 서버 C에서만 쓰고 GPU 요청에는 넣지 않는다. 발화·화자 ID와 언어를 해당 결과까지 유지한다.

| 호출자 → 담당자 | 함수 | 입력 | 결과 | 실패 시 조치 |
|---|---|---|---|---|
| 지호 → 상철 | [transcribe](../../../ai-worker/interpretation/stages/stt.py) [V02](../../agreements/fields.md#v02) | `request, audio, *, config, session` | `SttResult` · 중간/최종 원문과 오류 코드 | 지호가 중간 결과로 지시를 확정하지 않는다. 최종 오류면 해당 발화만 생략한다. |
| 지호 → 영민 | **호출 연결, 규칙은 영민** `decide_directive` [V03](../../agreements/fields.md#v03) | `current, previous, *, rules` · 게임·언어별 규칙 | `action, is_urgent, is_cancel, cancel_target_id` | 대상 불명은 영민이 ID를 비운다. 판별 실패 시 지호는 기존 지시를 유지하고 정상 번역 경로를 쓴다. |
| 영민 재생기 내부, 번역 대기열은 **제안** | `priority_key` [V04](../../agreements/fields.md#v04) | `is_urgent, sequence, segment_seq=0` | 대기 중 긴급 우선, 동순위는 발화·구간 순 | 순위를 못 받으면 지호와 영민이 기존 순서를 유지한다. 마감은 그대로 둔다. |
| 지호 → 상철 | [translate](../../../ai-worker/interpretation/stages/translation.py) [V04](../../agreements/fields.md#v04) | `request, *, config, session` · 언어별 1건 | `TranslationResult` · 번역문과 두 표시 또는 오류 | 지호가 오류 난 언어만 [skip](../../api/tts-room-functions.md#43-skip)한다. |
| 지호 → 영민 | [RoomPlayback.capture · update](../../../ai-worker/interpretation/playback.py) [V01](../../agreements/fields.md#v01)·[갱신](../../agreements/fields.md#queue) | 방 스냅샷. 갱신 시 다음 순번과 재접속자 | 시작 시 `UtteranceStart` 반환. 갱신 시 청자 상태 반영 | 지호가 이전 버전을 재조회하고 영민이 재접속자의 옛 대기분만 버린다. |
| 지호 → 영민 | [RoomPlayback.submit · skip](../../../ai-worker/interpretation/playback.py) [V12](../../agreements/fields.md#v12) | 제출은 번역 결과·시작 상태·순번, 생략은 순번·언어. 허용된 원음은 시작 상태와 함께 전달 | 제출은 `TtsResult` 또는 `None`, 생략은 반환값 없이 차례 종료 | 영민이 중복·청자 없음·취소를 구분한다. 지호가 제출한 건을 다시 생략하거나 원음으로 보내지 않는다. |
| 지호 → 영민 | [RoomPlayback.cancel](../../api/tts-room-functions.md#42-cancel) [V12](../../agreements/fields.md#v12) | `utterance_id` · 정정문이 가리키는 이전 발화 | 반환값 없이 해당 대기분만 한 번 취소 | 영민이 미등록 ID·늦은 결과를 무시한다. 화자 이탈은 별도 `cancel_speaker(participant_id)`다. |
| 지호 → 소희 | [VoiceClones.guard_original](../../../ai-worker/interpretation/stages/voice_clone.py) [V15](../../agreements/fields.md#v15) | 화자 ID·청자별 원음 허용 함수 | 대기·송출 시점에 쓸 `OriginalAudio.allowed` | 철회 전 발화는 권한이 복구돼도 지호와 영민이 다시 보내지 않는다. |
| 영민 → 소희 | [VoiceClones.ready_ids](../../../ai-worker/interpretation/stages/voice_clone.py) [V15](../../agreements/fields.md#v15) | 참여자 ID·샘플 ID·남은 확인 시간 | 사용 가능한 샘플 ID 집합 | 소희가 빈 집합을 돌려주면 등록음은 제외한다. 영민은 [403 차단](#voice) 여부도 확인한다. |
| 영민 → 소희 | **제안** `decide_voice(state)` [V09](../../agreements/fields.md#v09) | [voice_state](examples.json) · 재실·동의·설정·준비·거부 여부와 ID | `voice_plan` · 등록음/기본음/중단, ID와 대체 허용 여부 | 소희가 복제 불가와 참여 거부를 구분한다. 영민은 유효한 계획 없이 복제를 요청하지 않는다. |
| 영민 → 소희 | [VoiceClones.synthesize](../../../ai-worker/interpretation/stages/voice_clone.py) [V10](../../agreements/fields.md#v10) | `request, play, *, default, timeout_ms` | `play(bytes)`로 PCM 전달 후 `TtsResult` | 소희가 실패·시간 초과를 반환한다. 일부 전송 후에는 영민이 남은 조각을 버린다. |
| 영민 → 소희 | **제안** `decide_fallback(plan, **conditions)` [대체 조건](../../agreements/fields.md#plan) | [fallback](examples.json) · 권한·취소·전달량·시도 수·시간·청자 수 | 기본음 ID 또는 `None` | 등록음 실패 후 권한·청자·시간이 남고 취소·전달·재시도가 모두 없을 때만 영민이 [기본음](../../../contracts/voice/default.request.json)을 한 번 요청한다. 거절·오류면 종료한다. |

<a id="extensions"></a>

### 추가 연결 제안

그림의 **＋**와 아직 연결되지 않은 경로다. [추가 연결의 타입·값](../../agreements/fields.md#extra)과 아래 처리 이름은 협의용이며 현재 API에 새 필드나 호출 의무를 더하지 않는다.

| 담당자 | 연결 지점 | 입력 | 결과 | 실패 시 조치 |
|---|---|---|---|---|
| 상철 → 지호 | [인식·번역 공통 로그 담당 확인](https://github.com/kf-jungle/pingpong/pull/217#issuecomment-8187307163) | 단계별 소요 시간·오류와 워커의 순번·남은 시간 | 지호가 [워커](../../../ai-worker/interpretation/worker.py)에서 시작·종료·오류를 기록한다. 상철의 인식·번역 함수 인자는 유지한다. | 지호가 누락 값을 성공으로 집계하지 않는다. 음성·대화문은 기록하지 않는다. |
| 지호 → 영민 | 번역 재사용·비용 집계 | 방·발화·원문·언어 쌍·게임·용어 버전, 실제 호출 여부 | 영민이 재사용 가능 여부와 집계 기준을 제공. 지호가 현재 발화의 ID와 두 표시를 유지 | 지호가 불일치 시 새로 번역한다. 영민이 같은 요청을 [중복 집계하지 않는다](../../agreements/README.md#n18). |
| 지호 → 상철 → 영민 | 단독 의성어 분기 | 긴급 판별을 마친 일반 발화의 전체 원문·언어 | 상철이 단독으로 판별하면 지호가 허용된 원음을 넘기고 영민이 한 번만 재생 | 모호하거나 지시가 섞이면 지호가 번역한다. 무음·인식 실패·게임 효과음은 제외한다. |
| 지호 → 상철 → 영민 | [긴 문장 구간 전달](../../tts-playback.md#긴-문장을-앞부분부터-재생하기) | 안정된 원문 구간·발화 ID·이미 재생한 범위 | 상철이 보류/확정 구간을 반환하면 영민이 긴급·취소 확인 후 새 구간만 재생 | 대상·금지 의미가 모호하면 상철이 보류하고 지호가 후속 원문을 기다린다. |
| 지호 → 소희 | 서버 C 운율 실험 | 동의한 화자의 원음 구간 | 소희가 음높이·세기·말속도를 C 안에서만 분석 | 지호가 분석을 기다리지 않는다. 앱이나 합성 요청에 분석값을 넣지 않는다. |
| 상철·소희 → 지호 | [GPU 장애 대체](../../api/ai-interface.md#8-장애-시-동작-목표) | 단계별 실패와 외부 전송 허용 범위 | 허용된 경우에만 기존 단계 형식으로 대체 결과 반환 | 동의·권한을 확인하지 못하면 지호가 외부 전송을 막고 원음 통화를 유지한다. |

[담당자별 목록으로 돌아가기](README.md#start) · [전체 연결 표](../../agreements/README.md)
