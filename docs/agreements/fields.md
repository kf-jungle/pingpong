# 담당자 간 데이터 형식

[연결 표](README.md)에서 본 키를 여기서 찾는다. 키를 누르면 담당자와 실패 처리로 돌아간다. **필드별 담당**은 [일반 기능 19개](general.md)와 [공유 상태](../api/general/commands.md#state)에서 각 값을 누가 만들고 어떻게 받는지 보여 준다. 옆의 명세에는 전체 요청·응답이 있다.

[입장 E01~E09](#entry) · [통역 V01~V18](#voice) · [확장·품질 N01~N18](#more) · [추가 연결 제안](#extra)

**⑥ 타입과 필수 여부**　[기존 API의 필드 표](../api/README.md)가 기준이다. 아래 보충 항목은 별도 표시가 없으면 필수이며 `null`을 허용하지 않는다. 선택은 키를 생략할 수 있다는 뜻이다. `null`을 보낼 수 있으면 따로 적었다. Python의 `None`은 반환값 없음 또는 명시한 빈 값이다.

**⑦ 값과 기본값**　[공통 JSON 형식](../api/p0/README.md#13-형식)을 따른다. 언어는 `ko`, `en`, `ja`, `zh`, 시각은 UTC ISO 8601 문자열이다. ID와 토큰은 발급된 문자열을 유지한다. `integer`는 소수부 없는 정수로 보낸다. Java의 `long`을 브라우저와 주고받을 때는 [복귀 버전의 범위](../api/p0/room-friend-dm-file.md#임시방-복귀)처럼 필드별 한계를 확인한다. 예시의 숫자는 기본값이 아니다. 명시한 기본값이 없으면 임의로 채우지 않는다.

- REST 실패는 [오류 형식](../api/p0/README.md#12-실패-응답)의 `code: string`으로 구분한다. `message: string`은 안내용이다. `204`에는 응답 본문이 없다. WebSocket은 `type: string`과 이벤트별 `data: object`를 쓴다.
- **제안**은 함께 개발할 때 사용할 초안이다. 기존 API와 [공통 예시](../architecture/interpretation/examples.json)의 실제 지원 여부는 각 연결의 구현 상태를 따른다. 열린 쟁점은 [팀 확인 목록](../architecture/interpretation/README.md#팀-확인이-남은-부분)에 있다.

<a id="entry"></a>

## 입장과 연결

| 담당·명세 | ⑥ 타입·필수 여부·null | ⑦ 값·단위·기본값 |
|---|---|---|
| <a id="e01"></a>[E01](README.md#e01) · [필드별 담당](../api/general/room.md#p01) · [방 생성](../api/p0/room-friend-dm-file.md#post-rooms) · [초대 입장](../api/p0/room-friend-dm-file.md#post-invitescodejoin) | `nickname, speak_lang, listen_lang, notice_version: string`, `terms_accepted: boolean`, [동의 3개](../api/p0/README.md#consents). 선택 `request_id: string 또는 null`. [입장 응답](../api/p0/README.md#entryresponse) + 생성 시 `invite_url: string` | 약관 버전 `room-entry-v6`, 약관·AI는 `true`. 샘플·기록은 거부해도 `false`를 전송. 생성 추가 필드와 이름 길이, 정원은 생성 표 기준. 재전송은 같은 UUID v4. |
| <a id="e02"></a>[E02](README.md#e02) · [필드별 담당](../api/general/room.md#p06) · [현재 사용자](../api/tts-room-functions.md#61-currentuser) · [발급](../api/tts-room-functions.md#62-issuetokens) | `CurrentUser.type`은 `MEMBER` 또는 `GUEST`, `userId, guestId`는 각각 `String` 또는 `null`. `issueTokens`는 방·참여자 ID 두 `String`을 받아 두 토큰 문자열을 반환 | 회원과 게스트 중 한 ID만 유효하다. [서버 세션 참조](../../backend/src/main/java/com/pingpong/api/auth/CurrentUser.java)는 내부 `UUID` 또는 `null`이며 전송하지 않는다. 두 토큰의 용도는 E03·E06. |
| <a id="e03"></a>[E03](README.md#e03) · [필드별 담당](../api/general/room.md#p15) · [인증](../api/websocket-auth.md) · [재실](../api/tts-room-functions.md#63-isactive) | `auth`의 `room_token: string` → `auth.ok`의 `room_id, participant_id: string` 또는 `auth.error`의 `code, message: string`. [find](../api/tts-room-functions.md#66-room_token으로-참여자-찾기)는 `Optional<RoomParticipant>`, 재실은 `boolean` | 첫 메시지를 5초 안에 보낸다. [종료 코드](../api/websocket-auth.md#3-거부-응답과-close-코드) 4400·4401·4403·4408은 정수다. 토큰이 없거나 재실이 거짓이면 구독하지 않는다. |
| <a id="e04"></a>[E04](README.md#e04) · [필드별 담당](../api/general/room.md#p02) · [현재 상태·복귀](../api/p0/room-friend-dm-file.md#임시방-복귀) | `expected_participant_id: string`, `expected_session_version: integer`, `confirm_transfer: boolean`, 선택 `code: string`. [현재 상태](../../contracts/room/current.response.json)와 [복귀 성공](../../contracts/room/resume.response.json)은 별도 객체 | 버전은 0부터 JS 안전 정수 상한까지. 자동 복귀는 `confirm_transfer=false`를 보낸다. `resume_target`은 `room` 또는 `call`. 기한이 없으면 `reconnect_deadline_at: null`. |
| <a id="e05"></a>[E05](README.md#e05) · [필드별 담당](../api/general/room.md#p07) · [이탈](../api/tts-room-functions.md#64-ondisconnected) · [강제 해제](../api/tts-room-functions.md#65-disconnect) | [웹훅](../../backend/src/main/java/com/pingpong/api/call/LiveKitWebhookController.java)의 `event, room.name, participant.identity: string` → 방·참여자 ID 두 문자열. 해제도 같은 ID 쌍. 성공 시 본문 없음 | 유효한 서명과 `participant_left`, 사람인 `STANDARD`만 처리한다. 사람의 `kind`는 생략 가능. 워커·중복 이탈로 현재 연결을 종료하지 않는다. |
| <a id="e06"></a>[E06](README.md#e06) · [필드별 담당](../api/general/room.md#p06) · [통화 상태 PUT](../api/p0/room-friend-dm-file.md#put-roomsroom_idparticipantsmecall) · [연결](../../frontend/src/features/call/liveCall.ts) | 접속은 `livekit_token: string`, 화자 ID와 언어는 E07 기준. `target, participant_sid: string`과 E04 기대 버전 → `target: string`, `session_version: integer` | `target`은 `call` 또는 `room`. SID는 연결별 값이며 참여자 ID로 대체하지 않는다. 새 연결의 SID와 최신 버전을 사용한다. |
| <a id="e07"></a>[E07](README.md#e07) · [필드별 담당](../api/general/commands.md#state) · [방 상태·알림](../api/ai-interface.md#4-redis-spring-boot가-쓰고-워커가-읽음) · [스냅샷](../../ai-worker/interpretation/room_snapshot.py) | `room_id: str`, 비동기 조회는 키 `str` → `str`, `bytes` 또는 `None`. 결과 `RoomSnapshot`은 `version, glossary_version: int`, `room_id, game: str`, `participants: dict[str, dict]`, `terms`와 `glossary_error`는 V05 | 방 버전은 1씩 증가하고 용어 버전은 별도다. 참여자 배열을 ID로 찾는다. [기본음 ID](../api/tts-room-functions.md#5-redis-방-상태에-더하는-필드)는 V09 기준. 선택 `on_participants`는 참여자 사전을 받아 반환값이 없는 함수로 기본 `None`. |
| <a id="e08"></a>[E08](README.md#e08) · [필드별 담당](../api/general/room.md#p03) · [동의 PUT](../api/p0/consent-voice-message.md#put-roomsroom_idparticipantsmeconsents) · [샘플 PUT](../api/voice-sample.md#설정과-보관) | 동의는 `ai_processing, voice_sample, transcript: boolean` 모두 전송하고 세 값을 받는다. 샘플 선택은 별도 객체. `voice_sample_id`는 켤 때 필수 | 동의 변경은 전체 값, 복제만 끄기는 `voice_clone_on=false`. 미동의 상태에서 새 동의는 명시적 `grant_voice_consent=true`로만 추가한다. |
| <a id="e09"></a>[E09](README.md#e09) · [필드별 담당](../api/general/room.md#p11) · [초대 조회](../api/p0/room-friend-dm-file.md#get-invitescode) · [요약](../api/p0/README.md#roomsummary) | 경로 `code: string` → `RoomSummary`. [방 상세](../api/p0/room-friend-dm-file.md#get-roomsroom_id)의 `invite`는 권한에 따라 생략, 안의 `room_code`는 문자열 또는 `null` | 직접 입력한 방 코드는 숫자 6자로 앞자리 0 유지. 초대 링크의 경로 키도 문자열로 보존한다. 미발급은 `null`이고 조회만으로 참여가 생기지 않는다. |

<a id="voice"></a>

## 한 발화의 처리

| 담당·명세 | ⑥ 타입·필수 여부·null | ⑦ 값·단위·기본값 |
|---|---|---|
| <a id="v01"></a>[V01](README.md#v01) · [화자 입력](../../ai-worker/interpretation/worker.py) · [발화 시작](../../ai-worker/interpretation/playback.py) | `capture(RoomSnapshot) → UtteranceStart`. 시작 상태에 방 스냅샷과 청자 ID별 세션을 담는다. `participant_id, utterance_id: str`, `audio: bytes`, `sequence: int` | 16 kHz 모노 PCM16. 원본 마이크만 화자별 분리. 말끝 확정 순서로 방마다 1부터 증가하고 모든 언어에 같은 순번을 쓴다. |
| <a id="v02"></a>[V02](README.md#v02) · [인식 필드](../api/stt-translation.md#2-필드) · [함수](../../ai-worker/interpretation/stages/stt.py) | `transcribe(SttRequest, bytes) → SttResult`. `config`·`session`은 선택 키워드 인수. `words`는 배열, `error_code`는 문자열 또는 `null` | 인식기의 두 표시는 `false`. 단어 시각 미지원은 빈 배열. 최종 결과만 V03으로 보낸다. `STT_FAILED`와 `STT_TIMEOUT`은 실패. |
| <a id="v03"></a>[V03](README.md#v03) · [판별 제안](../architecture/interpretation/01-roles.md#directive) · [상세 필드](#directive) | `decide_directive(current, previous, *, rules)` → `action: str`, `is_urgent, is_cancel: bool`, `cancel_target_id: str 또는 None` | `translate` 또는 `cancel_only`. 확정 원문 기준. 이전 대상이 불명확하면 ID를 비운다. 금지 표현만으로 두 표시를 켜지 않는다. |
| <a id="v04"></a>[V04](README.md#v04) · [번역 필드](../api/stt-translation.md#2-필드) · [순서 제안](#directive) | `translate(TranslationRequest) → TranslationResult`. 청자 입력은 `participant_id, listen_lang: str`, `interpretation_on: bool`. 그룹은 언어별 청자 ID 목록 | 화자·같은 언어·통역 해제를 제외한다. 같은 언어는 한 번만 요청한다. [재시도](../api/stt-translation.md#3-결정)도 해당 언어의 마감 안에 포함한다. |
| <a id="v05"></a>[V05](README.md#v05) · [필드별 담당](../api/general/commands.md#p19) · [용어 필드](../api/ai-interface.md#합친-용어집-roomroom_idglossaryvn) · [조회](../../ai-worker/interpretation/room_snapshot.py) | `glossary_version: int`, `terms: tuple[Term, ...]`. `last: LastTerms 또는 None` 기본 `None`, `glossary_error: str 또는 None` 기본 `None` | 키의 버전과 본문 버전을 맞춘다. 같은 방의 마지막 정상 목록으로 대체한 경우 오류를 유지한다. 게임이나 맵이 바뀌었으면 대체하지 않고 용어 없이 통역한다. 인식과 번역이 한 발화의 용어 버전을 공유한다. |
| <a id="v06"></a>[V06](README.md#v06) · [필드별 담당](../api/general/commands.md#p14) · [교정·미리보기](../api/p0/glossary-server-translation.md#게임과-용어집) · [변경 알림](../api/websocket.md#2-방-이벤트-wsroomsroom_id) | `source_text, source_lang: string`. 미리보기는 `meaning: string` 필수. 저장은 `translations: object` 필수, `meaning`·`old_translations` 선택. 알림은 `action: string`과 [Term](../api/p0/README.md#term) | 저장 시 뜻을 생략하면 유지하고 빈 문자열이면 지운다. 번역은 언어별 문자열. 알림은 `upsert` 또는 `delete`. V17의 Redis 변경 번호와 구분한다. |
| <a id="v07"></a>[V07](README.md#v07) · [번역 결과](../../contracts/stages/translation.result.json) · [제출](#v12) | `TranslationResult`의 발화·화자·언어·본문은 `str`, 두 표시는 `bool`, 시간은 `int`, 오류는 `str 또는 None`. 순번과 시작 상태는 별도 인수 | ID·언어 일치, 오류 없음, 본문 있음일 때만 제출. `TRANSLATION_FAILED`·`TRANSLATION_TIMEOUT`은 해당 언어만 생략한다. |
| <a id="v08"></a>[V08](README.md#v08) · [업로드](../api/p0/consent-voice-message.md#post-voice-samples) · [인식·미리 듣기](../api/voice-sample.md#설정과-보관) | 등록은 `file_name, content_type: string`, `size_bytes: integer` → 샘플 ID·업로드 URL·만료 시각. S3 PUT은 파일 바이트. 인식은 `clip_samples: integer[]`, 미리 듣기는 WAV 응답 | 서명 URL 5분, 각 녹음 구간의 단위는 표본 수다. 인식·미리 듣기 모두 별도 동의 필수. 사용 가능 `204`와 방 복제 설정 E08은 구분한다. |
| <a id="v09"></a>[V09](README.md#v09) · [음색 제안](#plan) · [기본음](../api/tts-voice.md#3-기본-목소리-배정) | `decide_voice(voice_state) → voice_plan`. `ready_ids`는 서버 C에서 `set[str]`, JSON 예시에서는 문자열 배열 | 소희가 기본음·등록음·중단을 정한다. 번호 1~4는 `default_01`~`default_04`, 이후 순환. 권한 거부는 준비 지연과 구분한다. |
| <a id="v10"></a>[V10](README.md#v10) · [합성 필드](../api/tts-room-functions.md#41-tts-합성) · [호출](../../ai-worker/interpretation/stages/voice_clone.py) | `synthesize(request: TtsRequest, play, *, default: DefaultSynthesizer, timeout_ms: int) → TtsResult`. 콜백은 V11. [모델 요청](../api/voice-sample.md#통화-중-워커-c--gpu)은 별도 형식 | 기본음은 `voice_sample_id=null`. `default_voice_id` 필수. 음성 조각을 보내기 전 한 번만 [대체](#plan) 가능. V16 마감을 공유한다. |
| <a id="v11"></a>[V11](README.md#v11) · [음성 조각](../../ai-worker/interpretation/stages/voice_clone.py) · [종료](../api/tts-room-functions.md#41-tts-합성) | `play(bytes) → bool 또는 None`. 종료 시 `sample_rate_hz: int 또는 None`, `duration_ms: int`, `error_code: str 또는 None` 및 ID·언어·두 표시 | 24,000 Hz 모노 signed PCM16 LE. `True`는 재생 시작 신호다. 조각 전달 후에는 재시도하지 않는다. 성공 오류값은 `None`, 실패 시 샘플레이트는 `None`, 오류는 `TTS_TIMEOUT` 또는 `TTS_FAILED`. |
| <a id="v12"></a>[V12](README.md#v12) · [재생 인수](#queue) · [현재 함수](../../ai-worker/interpretation/playback.py) | `submit`은 `TtsResult` 또는 `None`, `skip`·`cancel`·`cancel_speaker`·`update`는 반환값 없음. `original`은 선택 `OriginalAudio`, 기본 `None` | `(sequence, target_lang)`별 제출 또는 생략 1회. 취소는 이전 발화 ID, 이탈은 참여자 ID 기준. 제출이 `None`이어도 다시 생략하지 않는다. |
| <a id="v13"></a>[V13](README.md#v13) · [송출](../../ai-worker/interpretation/playout.py) · [트랙](../api/livekit-audio.md#워커가-보내는-것) | `LiveKitOutput(listener_id: str, request: TtsRequest, pcm: bytes 또는 SpeechStream)`은 반환값 없음 | 청자·화자별 `interpretation:{listener_id}:{speaker_id}`. 화자는 `request.participant_id`로 고른다. 24 kHz 모노 PCM16으로 비어 있거나 홀수 바이트인 버퍼는 재생하지 않는다. 실제 앱 재생은 N15에서 별도 확인한다. |
| <a id="v14"></a>[V14](README.md#v14) · [필드별 담당](../api/general/commands.md#p16) · [AI 이벤트](../api/ai-interface.md#post-internalai-events) · [방 알림](../../contracts/websocket/interpretation.status.json) | `events: object[]`. 항목의 `event_id, room_id, type, at: string`, `data: object`. 상태는 `participant_ids: string[]`, `state: string`, `stage: string 또는 null` | `ok`·`failed`·`recovered`. 워커 단계는 `stt`·`translation`·`tts`, 정상이면 `null`. 대상 ID는 서버에서만 쓴다. [현재 수신 범위](../architecture/interpretation/01-roles.md#quality)에서 `voice_clone.status`는 아직 묶음 전송할 수 없다. |
| <a id="v15"></a>[V15](README.md#v15) · [권한·참조](../api/voice-sample.md#통화-중-워커-c--gpu) · [함수](../../ai-worker/interpretation/stages/voice_clone.py) | `ready_ids(participant_id: str, sample_id: str 또는 None, *, timeout_ms: int) → set[str]`. 원음 권한 함수는 [재생 인수](#queue) 참조 | 해당 ID 하나 또는 빈 집합. 빈 집합만으로 통역 자격을 판정하지 않는다. 검사 403은 합성·대체 원음 차단, 409는 복제 불가. 참조 URL 수명 15초. |
| <a id="v16"></a>[V16](README.md#v16) · [발화 마감](../../ai-worker/interpretation/worker.py) · [대체 조건](#plan) | 키 `(sequence: int, target_lang: str)`. 내부 마감은 단조 시계 기준 `float` 초, 합성에는 남은 `timeout_ms: int`만 전달 | [워커 기본값](../../ai-worker/interpretation/config.py)은 전체 3초, 원음 대체 10초(0 < 전체 < 원음). 먼저 닿는 전체·단계 마감을 적용한다. 잔여 시간이 0 이하면 합성을 새로 요청하지 않는다. |
| <a id="v17"></a>[V17](README.md#v17) · [필드별 담당](../api/general/commands.md#p18) · [저장](../api/p0/glossary-server-translation.md#post-roomsroom_idglossary) · [갱신](../api/ai-interface.md#pubsub-roomroom_id) | 저장 요청은 V06. 서버 내부 `room_id: string`과 `version, glossary_version: integer`, 변경 알림의 `data.glossary_version: integer` | [저장 시](../../backend/src/main/java/com/pingpong/api/glossary/RoomGlossarySnapshots.java) 용어 버전은 1부터, 갱신마다 용어(`int`)·방(`long`) 버전 각각 +1. 요청에 버전 인수를 추가하지 않는다. 실제 적용은 V05 재조회와 [B3](../guide/terms.md#b3)로 확인한다. |
| <a id="v18"></a>[V18](README.md#v18) · [필드별 담당](../api/general/commands.md#p16) · [통화 PATCH](../api/p0/auth-profile-call.md#patch-roomsroom_idparticipantsmesettings) · [복제 PUT](../api/voice-sample.md#설정과-보관) | 변경할 `speak_lang, listen_lang: string`, `interpretation_on: boolean`만 전송 → [Settings](../api/p0/README.md#settings). 복제 요청·응답은 E08 | 세 필드 중 하나 이상을 보낸다. 생략한 값은 유지한다. 변경은 다음 발화부터 적용한다. |

<a id="more"></a>

## 확장 기능과 품질

N01~N14는 설계 기준이다. N15~N18에서 제안한 측정·시험 필드는 기존 서버 이벤트와 분리해 기록한다.

| 담당·명세 | ⑥ 타입·필수 여부·null | ⑦ 값·단위·기본값 |
|---|---|---|
| <a id="n01"></a>[N01](README.md#n01) · [필드별 담당](../api/general/commands.md#p19) · [비공개 명령](../api/ai-interface.md#post-internalvoice-commands-p0) | `event_id, room_id, participant_id, lang, text: string`, `command_id: string 또는 null`. 응답은 명령 ID·상태와 `code: string 또는 null`, `reply: object 또는 null` | 질문을 들은 뒤 호출어 없이 한 말에만 이전 ID, 나머지는 `null`. 같은 요청은 같은 이벤트 ID. 응답이 있으면 `text, lang` 모두 문자열. 상태는 N03과 맞춘다. |
| <a id="n02"></a>[N02](README.md#n02) · [필드별 담당](../api/general/commands.md#p18) · [방 코드](../api/ai-interface.md#7-에이전트) · [권한](../api/p0/README.md#room) | `get_invite_code` 인자 없음. 방·참여자 ID는 인증 문맥에서 가져온다. `room_code_view: string`, [회신](../api/websocket.md#4-에이전트-이벤트)의 `values.room_code: string 또는 null` | `host` 또는 `all`. 기본은 방장. 숫자 6자 중 앞자리 0도 유지한다. E09처럼 발급 전은 `null`이다. |
| <a id="n03"></a>[N03](README.md#n03) · [필드별 담당](../api/general/commands.md#p14) · [승인과 회신](../api/websocket.md#4-에이전트-이벤트) | 공통 `command_id: string`. 확인 요청은 `name: string, values: object`. 응답은 `answer: string`. 회신은 `state: string` 및 명세의 nullable 필드 | 승인 값은 `yes` 또는 `no`. 회신 상태는 `done`, `clarifying`, `needs_confirm`, `rejected`, `cancelled`, `failed`. 묵시적 승인 없음. |
| <a id="n04"></a>[N04](README.md#n04) · [필드별 담당](../api/general/channel.md#p17) · [채널 입장](../api/p0/glossary-server-translation.md#post-channelschannel_idjoin) · [내부 함수](../api/tts-room-functions.md#67-joinroom) | `channel_id: string` + [EntryRequest](../api/p0/README.md#entryrequest) → [EntryResponse](../api/p0/README.md#entryresponse). 내부 `nickname`은 문자열 또는 `null` | 회원의 음성 채널 입장이다. 내부 닉네임이 비면 회원 프로필 사용. 임시방 전용 E01 필드를 더하지 않는다. |
| <a id="n05"></a>[N05](README.md#n05) · [필드별 담당](../api/general/chat.md#p12) · [메시지 생성](../api/p0/consent-voice-message.md#post-channelschannel_idmessages) · [Message](../api/p0/README.md#message) | `channel_id, client_message_id: string`, 선택 `text, reply_to_id, thread_root_id: string`, `file_ids: string[]` → 저장한 메시지 객체 | 본문 또는 첨부가 필요하다. 작성자는 세션에서 구한다. `client_message_id`는 재전송 때 유지하고 저장된 `message_id`와 구분한다. |
| <a id="n06"></a>[N06](README.md#n06) · [필드별 담당](../api/general/chat.md#p04) · [DM·차단](../api/p0/room-friend-dm-file.md#dm과-차단) · [Dm](../api/p0/README.md#dm) | 생성은 `user_ids: string[]` → DM의 `channel_id: string`. 접근 검사는 `user_id, channel_id, action: string` → `allowed: boolean` | 본인 제외 1명은 1:1, 2명 이상은 그룹. `read`·`send`·`call` 검사에는 `message_id`를 생략하고 `edit`·`delete`는 N12를 따른다. |
| <a id="n07"></a>[N07](README.md#n07) · [필드별 담당](../api/general/chat.md#p13) · [메시지 번역](../api/p0/glossary-server-translation.md#메시지-번역) | `channel_id: string`, `message_ids: string[]`, `lang: string` → `items[]`의 `message_id, status: string`, `text: string 또는 null` | `ok`는 번역문, `failed`는 `null`. 결과는 ID로 연결한다. 최대 묶음 수는 명세에서 미정이므로 클라이언트가 고정 상한을 전제하지 않는다. |
| <a id="n08"></a>[N08](README.md#n08) · [필드별 담당](../api/general/chat.md#p05) · [파일 발급·조회](../api/p0/room-friend-dm-file.md#파일) · [File](../api/p0/README.md#file) | `file_name, content_type: string`, `size_bytes: integer` → `file_id, upload_url, expires_at: string`. 조회의 `download_url, expires_at`은 문자열 또는 `null` | 크기는 바이트, URL 기한은 UTC. `pending`·`rejected`는 다운로드 주소와 기한 모두 `null`, `ready`만 다운로드 가능. V08의 녹음 한도를 적용하지 않는다. |
| <a id="n09"></a>[N09](README.md#n09) · [필드별 담당](../api/general/chat.md#p09) · [프로필 PATCH](../api/p0/auth-profile-call.md#patch-me) · [사용자](../api/p0/README.md#user) | 선택 `avatar_file_id: string 또는 null` → 갱신한 [내 정보](../api/p0/README.md#myprofile) | 아직 지원하지 않아 보내면 422. 지원한 뒤 생략은 유지, `null`은 삭제, 본인 이미지 파일 ID는 변경이다. 업로드 주소나 빈 문자열로 삭제를 요청하지 않는다. |
| <a id="n10"></a>[N10](README.md#n10) · [필드별 담당](../api/general/channel.md#p08) · [DM 발신](../api/p0/auth-profile-call.md#post-dmschannel_idcall) · [수신 알림](../api/websocket.md#3-개인-이벤트-wsme) | `channel_id: string` + [입장 요청](../api/p0/README.md#entryrequest) → 발신자의 입장 응답. `call.incoming`은 `room_id: string`과 `from_user: object` | DM 채널 ID와 통화방 ID를 구분한다. 수신자에게 발신자의 토큰을 넘기지 않는다. 수락 시 본인의 토큰을 받는다. |
| <a id="n11"></a>[N11](README.md#n11) · [필드별 담당](../api/general/channel.md#p17) · [음성 권한](../api/general/channel.md#access) · [채널 권한](../api/general/channel.md#p17) | 음성 검사 예시는 `user_id, server_id, channel_id, action: string` → `allowed: boolean`. 단건은 `ChannelAccess.require` 또는 `can`, 서버 목록은 `readableChannels(userId, serverId)` → `Map<String, Boolean>` | 음성은 `connect`·`speak` 각각 확인. 문자는 `READ`·`WRITE`를 구분한다. `require`는 성공 시 `void`, 거절 시 `FORBIDDEN`이다. `can`은 `boolean`을 반환한다. 목록의 키는 읽을 수 있는 채널 ID이고 값은 쓰기 가능 여부다. `false`는 읽기 전용이며 비회원은 빈 결과를 받는다. |
| <a id="n12"></a>[N12](README.md#n12) · [필드별 담당](../api/general/chat.md#p04) · [수정·삭제](../api/p0/consent-voice-message.md#메시지) | DM 검사 예시는 `user_id, channel_id, message_id, action: string` → `allowed: boolean`. 수정은 `text: string` 필수 | 검사 값은 `edit` 또는 `delete`. 수정은 `PATCH` 후 수정본 반환, 삭제는 `DELETE` 후 204. 다른 동작의 권한을 재사용하지 않는다. 서버 위임 삭제는 `manage_messages`와 최고 역할을 함께 확인하며 작성자별 R072 표시는 인가 근거로 쓰지 않는다. |
| <a id="n13"></a>[N13](README.md#n13) · [필드별 담당](../api/general/channel.md#p10) · [집행 예시](../../contracts/examples/moderation.applied.json) · [감사 조회](../api/rest.md#11-신고--제재) | `recordSanction` 내부 예시는 `action_id, server_id, actor_user_id, target_user_id, action, applied_at: string` → 기록 성공 여부 `boolean` | 확정한 `ban`·`unban`만 전달한다. 같은 집행은 같은 ID·UTC 시각을 유지한다. 기록 실패 시 집행은 반복하지 않는다. 원문·토큰 제외. |
| <a id="n14"></a>[N14](README.md#n14) · [필드별 담당](../api/general/commands.md#p16) · [음량](../../frontend/src/features/room/roomSession.ts) · [명령 인자](../api/ai-interface.md#7-에이전트) | `scaleRoomParticipantVolume(participantId: string, percent: number) → { before, after } \| null`. `setOriginalAudio(lang: Lang, on: boolean) → void`. 음량 명령은 대상 ID·`mode: string`·`value: integer` | [개인 슬라이더](../../frontend/src/features/room/ParticipantItem.tsx)는 절대 음량 0~200%(5% 간격), 미설정 100%. `scale`은 현재 값에 대한 비율(%). [명령 결과](../api/websocket.md#4-에이전트-이벤트)는 요청자 기기가 `command_id`와 `ok: boolean`으로 보고한다. |
| <a id="n15"></a>[N15](README.md#n15) · [송출](../api/ai-interface.md#post-internalai-events) · [기기 보고 제안](../api/websocket.md#5-재생-시각-보고-및-미결정-사항) | `quality.recorded`의 `total_ms: integer 또는 null`. 제어 제안은 `track_sid, utterance_id: string`, `segment_seq: integer`, `action: string`(`start` 또는 `cancel`). `playback.started`는 발화 ID, `played_at: string`, `clock_offset_ms: integer` | 구간은 0부터, 보정량은 서버−기기 시각으로 음수도 허용한다. 서버 송출과 앱 재생을 분리한다. 보정 불가·보고 누락은 0ms로 채우지 않는다. |
| <a id="n16"></a>[N16](README.md#n16) · [단계별 결과](../api/ai-interface.md#post-internalai-events) · [평가](../qa-mvp.md#4-ai-통역-품질-평가) | `source_lang, target_lang, utterance_id, result: string`, `failed_stage: string 또는 null`, `stage_ms`의 세 값은 정수 또는 `null`. 평가표 제안은 `sample_id: string`, `correct: boolean 또는 null` | 경과 시간은 0 이상 밀리초, 미실행은 `null`. `interpreted`·`original`·`live`·`skipped`와 오역 여부를 분리한다. 미평가는 `null`, 표본 연결은 N17·N18 기준. |
| <a id="n17"></a>[N17](README.md#n17) · [배포](../../infra/README.md) · [워커 환경](../../infra/worker/README.md) | 시험 기록 제안. `run_id, commit_sha: string`, `models: object`, `gpu_types: string[]` → `verified: boolean` | 실행 단위 ID와 전체 커밋 해시를 쓴다. `models`는 `stt`·`translation`·`tts`별 `mode: string`(`mock` 또는 `real`)과 `model_id: string 또는 null`. 모의 모델은 ID가 없으면 `null`. GPU 없는 실행은 빈 배열. 확인 실패 시 실측에서 제외한다. |
| <a id="n18"></a>[N18](README.md#n18) · [부하 조건](../qa-mvp.md#5-엔지니어링-검증) · [표본](../qa-mvp.md#4-ai-통역-품질-평가) | 시험 기록 제안. `run_id, sample_id, utterance_id, source_lang: string`, `speaker_count, listener_count: integer`, `target_langs: string[]` → `evaluated, correct_count: integer`, `accuracy: number 또는 null` | 동시 화자는 1명 이상, 청자는 0명 이상. 언어 목록은 중복 제거. 같은 회차·표본·발화·목표 언어 중복 제외. `0 ≤ correct_count ≤ evaluated`. 정확도는 정답 수/평가 수(0~1), 평가 0건이면 `null`. |

<a id="directive"></a>

## V03·V04 판별과 대기 순서 제안

[지호가 넘기는 후보와 영민의 판단](../architecture/interpretation/01-roles.md#directive) · [정정·취소 예시](../architecture/interpretation/examples.json)

| 함수의 입력·결과 | ⑥ 필드와 타입 | ⑦ 기준 |
|---|---|---|
| `current`, `previous.turn` | `room_id, worker_epoch, participant_id, speaker_sid, utterance_id, text: str`, `sequence: int` | 실행 ID와 연결 SID까지 같은 화자의 이전 차례만 후보로 쓴다. 이번 순번보다 작아야 한다. 원문은 최종 인식에 성공한 텍스트다. 미리 번역할 때는 순번이 없어 워커가 다음에 매길 번호를 넘긴다. |
| `previous` | `turn`과 `pending: bool`이 필수인 객체 또는 `None` | 지호가 인식 실패를 빼고 직전 발화를 넘긴다. 없으면 `None`, 청자 한 명이라도 재생 미완료면 `pending=true`다. 워커의 통역 작업과 재생기의 `is_pending(utterance_id)`를 함께 본다. |
| 앞말의 지시 여부 | 영민의 판별 함수 내부 판단안. 입력 필드 없음 | `pending=true`이고 앞말이 취소 대상 지시로 확인될 때만 그 ID를 반환한다. 재생 중단 범위는 [B2](../guide/speech.md#b2)에서 정한다. |
| `rules` | `game: str 또는 None`, `source_lang: str`로 고른 규칙 묶음. 분류 함수에 필수 키워드 인수로 전달 | 판별 규칙의 내부 형식은 영민이 관리한다. 판별 실패 시 두 표시를 끄고 이전 지시는 유지한다. |
| `action, is_urgent, is_cancel, cancel_target_id` | [V03](#v03)의 네 필드를 모두 반환한다. | 정정은 `translate`와 이전 ID, 취소만 요청하면 `cancel_only`로 이번 차례를 닫는다. `is_cancel=false` 또는 대상 불명이면 ID는 `None`이다. `cancel_only`는 취소 요청 자체가 분명할 때만 사용한다. 현재 ID와 다른 화자의 ID는 금지한다. 워커는 넘긴 앞말과 ID가 다르면 취소하지 않고 이번 말을 번역한다. 앞말을 이미 들은 사람이 있으면 `cancel_only`도 번역해 들려준다([PP-43](../features/PP-43.md)). |
| `priority_key` | `is_urgent: bool, sequence: int, segment_seq: int = 0` → `tuple[int, int, int]` | 첫 값은 긴급 0·일반 1, 다음은 발화(1부터)·구간(0부터) 순번이다. 재생기는 이 값이 작은 말부터 합성과 재생을 시작한다. 번역은 즉시 요청하며, 긴급 요청의 지연을 확인한 뒤 대기열을 도입할 때만 이 순서로 정렬한다. |

<a id="plan"></a>

## V09·V10 음색과 한 번의 대체 제안

[소희의 음색 판단](../architecture/interpretation/01-roles.md#voice) · [영민의 합성 요청](../architecture/interpretation/01-roles.md#stream) · [공통 예시](../architecture/interpretation/examples.json)

| 객체 | ⑥ 필드와 타입 | ⑦ 기준 |
|---|---|---|
| `voice_state` | `active, access_denied, clone_consent, voice_clone_on, redis_synced: bool` | 재실·통역 자격을 확인할 수 없거나 거부되면 중단한다. 복제 동의·설정·동기화를 모두 확인했을 때만 등록음을 검토한다. |
| `voice_state` | `voice_sample_id: str 또는 None`, `default_voice_id: str`, `ready_ids: set[str]` | 미등록은 `None`, 준비된 샘플 없음은 빈 집합. 현재 화자의 승인된 ID가 집합에 있을 때만 등록음을 쓴다. |
| `voice_plan` | `mode, default_voice_id: str`, `voice_sample_id: str 또는 None`, `allow_default_retry: bool` | `clone`은 승인된 샘플 ID, `default`·`stop`은 `None`. `stop`이면 합성하지 않는다. 대체 허용은 `clone`일 때만 가능하다. |
| `fallback.conditions` | `active, access_denied, cancelled: bool`, `emitted_bytes, retries, remaining_ms, listener_count: int` | 전달 바이트와 시도 수는 0 이상, 재시도는 0~1회. 재실·허용 상태에서 취소되지 않고 바이트와 재시도 수 모두 0, 남은 시간(ms)과 청자 수가 모두 양수여야 한다. |
| `decide_fallback(plan, **conditions)` | 위 계획·조건을 전부 입력 → 기본음 ID `str` 또는 `None` | 대체 허용과 모든 조건을 충족할 때만 기본음 ID를 준다. 현재 `VoiceClones.synthesize`가 이미 대체를 수행하면 추가 요청하지 않는다. |

<a id="queue"></a>

## V12·V13 재생 함수의 인수

[현재 RoomPlayback](../../ai-worker/interpretation/playback.py) · [원음 권한](../../ai-worker/interpretation/stages/voice_clone.py) · [취소](../api/tts-room-functions.md#42-cancel) · [생략](../api/tts-room-functions.md#43-skip)

| 함수·객체 | ⑥ 필드와 타입 | ⑦ 기준 |
|---|---|---|
| `update` | `snapshot: RoomSnapshot`, `next_sequence: int`, 선택 `reconnected: Set[str]` | 다음 순번은 1 이상. 재연결자 기본값은 빈 집합이다. 이전 연결에서 받은 대기분은 새 연결에 넘기지 않는다. |
| `submit` | `translation: TranslationResult`, `snapshot: RoomSnapshot 또는 UtteranceStart`, `sequence: int`, 선택 `ready_voice_sample_ids: Set[str]`·`original` | 준비된 ID 기본값은 빈 집합이다. 한 번 캡처한 발화 시작 상태를 모든 언어에 전달한다. |
| `skip` | `sequence: int, target_lang: str`. `snapshot`은 제출과 같은 타입 또는 `None`. `original`도 선택 | 두 선택 인수 기본값은 `None`. 대체 원음을 넘길 때는 시작 상태도 전달한다. |
| `cancel`, `cancel_speaker` | 각각 `utterance_id: str`, `participant_id: str` | 이전 발화 하나를 취소할 때와 화자 이탈을 구분한다. |
| `OriginalAudio` | `utterance_id, participant_id: str`, `pcm: bytes`, `play_before: float`, `allowed, already_heard: Callable[[str], bool]`, `sink`는 V13 송출 함수 형식 | 24 kHz 모노 PCM16. 단조 시계 초 단위의 기한 전, 해당 청자에게 허용되고 아직 듣지 않은 경우만 사용한다. |
| `guard_original` | `participant_id: str`과 `allowed: Callable[[str], bool]` → 같은 형식의 함수 | 함수의 입력은 청자 ID다. 대기·송출 시 재확인한다. 거절된 발화를 권한 복구 뒤 다시 살리지 않는다. |

<a id="extra"></a>

## 추가 연결 제안

[담당자·결과·실패 처리](../architecture/interpretation/01-roles.md#extensions)와 같이 읽는다. 아래 값은 실험이나 추가 연결을 할 때만 쓴다. 공개 요청에 필드를 추가하지 않는다.

| 연결 | ⑥ 함께 쓸 형식 | ⑦ 값·범위·기본값 |
|---|---|---|
| [인식·번역 로그](../../ai-worker/interpretation/latency.py) | `sequence: int`, `stage: str`, `duration_ms, remaining_ms: int 또는 None`, `error_code: str 또는 None` | 지호의 워커가 `stt` 또는 `translation`의 시작·종료·오류를 기록한다. 경과 시간은 0 이상, 잔여 시간은 음수도 가능. 미측정은 `None`, 오류는 V02·V07 기준. 원문과 음성은 기록하지 않는다. |
| 번역 재사용·비용 | `room_id, utterance_id, text, source_lang, target_lang: str`, `game: str 또는 None`, `glossary_version: int` → `reused, called: bool`, `translated_text: str 또는 None` | 같은 방·본문·언어 쌍·게임·용어 버전에서만 재사용한다. 실제 호출한 경우만 발화 ID·목표 언어·시도 번호(1부터)로 집계한다. 재사용해도 이전 발화의 두 표시를 가져오지 않는다. |
| 단독 의성어 | `text, source_lang: str` → `is_sound_only: bool` | 일반 발화의 최종 원문 전체가 일치할 때만 참. 불명확하면 거짓. 실제 게임 효과음·인식 실패는 검사에서 제외한다. |
| [긴 문장](../tts-playback.md#긴-문장을-앞부분부터-재생하기) | `utterance_id, text: str`, `segment_seq: int`, `played_through: int 또는 None` → `action: str`, `translated_text: str 또는 None` | 구간은 0부터, 미재생은 `None`. `WAIT`는 텍스트 없음, `COMMIT`은 새 구간 번역문이 있어야 한다. |
| 운율 실험 | V02의 `audio: bytes` → `pitch_hz, rms, syllables_per_second: float 또는 None` | 유성 구간 기본 주파수는 양수 Hz, 진폭 정규화 후 RMS는 0~1, 속도는 초당 음절 수 0 이상. 미측정은 `None`. C 안에서만 사용한다. |
| [장애 대체](../api/ai-interface.md#8-장애-시-동작-목표) | `stage: str`, `error_code: str`, `external_allowed: bool`과 해당 단계 요청 → V02·V07·V11의 결과 | 단계별로 전송할 데이터의 동의와 권한을 확인한다. 하나라도 불명확하면 외부로 보내지 않는다. |

[담당자별 가이드](../architecture/interpretation/README.md#start) · [연결 표](README.md)
