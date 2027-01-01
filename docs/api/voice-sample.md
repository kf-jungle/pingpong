# 목소리 등록과 통화 합성 (PP-22)

## 설정과 보관

브라우저 API의 공통 접두사는 `/api/v1`이다. 등록은 본인 세션으로, 방 설정은 해당 방의 `room_token`으로 요청한다. [직접 녹음 등록](../PP-22.md)은 녹음 시작 시 자동 전송과 보관에 동의를 받는다. 자동 또는 수동으로 녹음을 마치면 기기 검사와 소유자 확인을 거쳐 한 번 업로드하고 바로 `preview`를 호출한다. 취소하면 업로드 주소를 요청하지 않는다. 이전 세 구간 녹음용 `recognize`는 선택 API다.

| 요청 | 결과 |
|---|---|
| `GET /voice-profile` | [조회 예시](../../contracts/voice/account-profile.response.json)처럼 현재 세션의 `user_id`, 준비된 `voice_sample_id`, 회원의 다음 통화 자동 사용 여부 `auto_voice`를 반환한다. 미등록이면 샘플 ID가 null이고 게스트는 두 ID가 null, 자동 사용은 false다. 응답을 캐시하지 않는다. |
| `PUT /voice-profile` | 로그인한 회원이 [설정 예시](../../contracts/voice/account-profile.request.json)처럼 본인 `user_id`와 불리언 `auto_voice`를 보낸다. 성공하면 204다. 다른 계정은 403, AI 처리 미동의 시 켜기는 422다. |
| `POST /voice-samples` | [등록 요청](../../contracts/voice/create.request.json)으로 5분간 유효한 [업로드 주소](../../contracts/voice/create.response.json)를 받는다. 브라우저에서 S3로 직접 PUT한다. |
| `POST /voice-samples/{id}/recognize` | [세 구간의 표본 수](../../contracts/voice/recognize.request.json)를 검증한 뒤 [인식 결과](../../contracts/voice/recognize.response.json)를 반환한다. |
| `POST /voice-samples/{id}/preview` | [동의](../../contracts/voice/preview.request.json)를 확인하고 24 kHz 모노 PCM16 WAV를 반환한다. 성공해도 통화 복제는 자동으로 켜지지 않는다. |
| `GET /voice-samples/{id}/availability` | 본인에게 사용 가능한 샘플이면 204, 만료·삭제·소유자 불일치면 422다. 파일과 읽기 주소는 반환하지 않는다. |
| `GET /rooms/{room_id}/participants/me/voice-sample` | [현재 설정](../../contracts/voice/bind.response.json)을 반환한다. |
| `PUT /rooms/{room_id}/participants/me/voice-sample` | [선택 요청](../../contracts/voice/bind.request.json)을 적용하고 GET과 같은 형태로 반환한다. |
| `POST /rooms/{room_id}/participants/me/voice-sample/automatic` | [동의](../../contracts/voice/automatic.request.json) 후 201과 [업로드 주소](../../contracts/voice/create.response.json)를 받는다. |
| `POST /rooms/{room_id}/participants/me/voice-sample/automatic/{id}/complete` | 본문 없음. 준비가 끝나면 200과 [적용 결과](../../contracts/voice/automatic.response.json)를 반환한다. |
| `DELETE /rooms/{room_id}/participants/me/voice-sample/automatic/{id}` | 본문 없음. 그 시도의 등록만 해제하고 200과 현재 방 설정을 반환한다. |
| `DELETE /voice-samples/{id}` | 즉시 사용을 차단하고 방 연결과 목소리 동의를 해제한다. 삭제에 성공하면 204다. |

**필드 기준**　[등록](p0/consent-voice-message.md#post-voice-samples)과 아래 표에서 선택 표시가 없는 키는 필수다. `null` 허용과 생략은 별개이며 동의는 추정하지 않는다.

| 경로 | 타입·누락 허용 | 값과 단위 |
|---|---|---|
| [인식·미리 듣기](../../backend/src/main/java/com/pingpong/api/voice/VoiceCloneController.java) | `consent: boolean`. 인식만 `clip_samples: integer[]` → `texts: string[]` | 명시적 `true`. 세 구간을 순서대로 전송. 각 8,000~208,000개 표본, 빈 원소·`null` 불가. 응답은 같은 순서의 인식문 |
| [방 설정 PUT](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java) | `voice_clone_on: boolean`, 조건부 `voice_sample_id: string`, 선택 `grant_voice_consent: boolean` | 켤 때 ID 필수. `vs_[a-zA-Z0-9_-]+`, 전체 128자 이내. 끌 때 ID 생략. 새 동의는 `true`만 유효하며 생략·`null`은 동의 추가 없음 |
| 방 설정 GET·PUT 결과 | `voice_sample_id: string 또는 null`, `state: string`, `voice_clone_on, voice_sample_consent, ai_processing_consent, transcript_consent: boolean`, 선택 `automatic: boolean` | [샘플 상태](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleService.java)는 `none`(미연결), `collecting`, `ready`, `failed`. 미연결은 ID가 `null`이다. 준비와 사용 설정은 독립적 |

[세 구간 인식](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleService.java)은 `audio/wav`만 받는다. 16 kHz 모노 PCM16에서 구간 사이 두 번의 무음은 각각 4,000표본(250ms)이다. `clip_samples`에는 무음을 빼고 적는다. 등록 크기는 헤더를 포함해 `44 + 2 × (8,000 + 세 구간 표본 수의 합)`바이트여야 한다.

### 회원 계정에 목소리 한 개 등록

- 직접 등록과 자동 등록의 발급 요청에 사용자가 저장에 동의한 계정의 `save_to_account_id`를 추가한다. 게스트는 생략한다. 서버는 세션 또는 방 토큰으로 본인을 확인하고 ID가 일치하지 않으면 422로 거절한다. 계정 AI 처리 동의와 별개로 목소리 저장에 동의해야 한다. 기존 임시 등록을 자동 전환하지 않는다.
- 회원은 WAV만 등록한다. 직접 등록은 첫 미리 듣기, 자동 등록은 완료 요청에서 형식을 확인하고 [등록 전용 추출기](../../infra/voice_encoder/README.md)로 X-vector를 한 번 만든다. 원본을 삭제한 다음 특징으로 합성한 음성을 검증한다. 성공한 경우에만 계정에 암호화해 저장한다. 한 계정에 먼저 등록된 목소리가 있으면 덮어쓰지 않는다.
- 미완료 업로드는 5분 후 만료된다. 추출 실패 시에도 원본 삭제를 시도한다. 삭제가 실패하면 등록되지 않으며 정리 작업에서 재시도한다. 서명 만료 1분 뒤에 늦게 올라온 파일도 다시 지운다. 원본과 특징은 브라우저에 반환하지 않는다.
- 계정 등록을 마치면 자동 등록도 개인 목소리로 바뀐다. 앱은 다음 로그인에 계정에서 ID를 조회하고 자동 사용을 선택한 회원의 동의를 방마다 확인해 켠다. 복제 끄기, 퇴장, 로그아웃은 특징을 유지한다. 목소리 삭제, 연결된 방의 목소리 동의 철회, 계정 AI 동의 철회, 계정 삭제는 저장한 특징을 지운다. 다시 등록하려면 새로 녹음한다.

### 가입 및 입장 시 선택

- [이메일 가입](../../contracts/account/email-signup-auto-voice.request.json)과 Google 가입 요청에서 선택 필드 `auto_voice: true`를 보내면 새 회원에 한해 동의 시각을 저장한다. 생략 시 꺼짐이다. 자동 사용 해제는 현재 사용 중인 목소리나 저장된 특징을 지우지 않는다. 계정 목소리를 삭제하거나 AI 처리 동의를 철회하면 자동 사용도 해제한다.
- 새 참여자에게만 회원의 계정 설정 또는 게스트의 해당 입장 요청 `consents.voice_sample`을 반영한다. [방 목소리 조회](../../contracts/voice/entry.response.json)에 `auto_voice_pending: true`가 있을 때만 자동 적용을 시도한다. 대기 중인 방에서 끄면 해당 방의 대기를 해제한다.
- 통화 연결과 마이크 활성화 후, 준비된 회원 목소리는 방 설정 PUT으로 연결하고 그 외에는 자동 등록 POST를 호출한다. 이 두 경로의 자동 적용에는 `?from_entry=true`를 붙인다. 서버에서 AI 처리, 현재 회원 또는 게스트의 선택, 미사용 대기 상태를 다시 확인하고 한 트랜잭션으로 대기를 해제한다. 같은 방에서 취소·실패한 뒤 음소거 해제만으로 재시도하지 않는다. 설정에서 직접 시작할 때는 기존 별도 동의 경로를 유지한다.

### 통화 중 한 번만 자동 등록

[방 등록](../PP-144.md)은 방 토큰과 본인 참여자 ID로만 처리한다. 위 세 경로는 게스트와 회원이 공통으로 사용한다. 방 설정 조회에서만 임시 샘플을 `automatic: true`로 구분한다. 회원은 완료 후 이 키가 사라지고 개인 목소리로 전환된다.

1. 수집 전 `grant_voice_consent`에 불리언 `true`가 필요하다. 누락·거짓·문자열은 422다. AI 통역 미동의나 연결된 샘플이 있으면 409다. 같은 소유자의 주소 발급은 수동과 합쳐 5분에 10건까지다. 초과하면 429다.
2. 발급 시 `collecting`, `voice_clone_on=false`다. 입력 장치에서 선별한 3초를 16 kHz 모노 PCM16 WAV(48,000개 샘플, 헤더 포함 96,044바이트)로 만든다. 업로드 직전 현재 동의, ID, 상태를 다시 확인한다. 서명 주소 유효시간은 5분이며 `Content-Type: audio/wav`, `If-None-Match: *`로 S3에 직접 PUT한다. 여기에 세션이나 방 토큰을 보내지 않는다.
3. 완료 요청은 WAV 길이와 음량(20ms씩 총 150개 구간 중 최소 100개가 기준 이상)을 확인하고 화자 등록과 짧은 문구의 첫 합성으로 준비 상태를 검사한다. 확인용 소리는 앱으로 전달하지 않는다. 녹음 검증 실패는 422, 권한이나 준비 조건이 맞지 않으면 409다. 처리 중 중복 요청은 429일 수 있다. 준비와 참여자 적용은 같은 트랜잭션에서 확정한다. 성공 전까지 통역은 기본음을 유지한다. 늦게 돌아온 결과로 취소된 시도를 다시 켤 수 없다.
4. 게스트 또는 완료 전 회원은 끄기, 철회, 퇴장, 소유자 변경 시 사용을 막는다. 해당 ID의 DELETE는 여러 번 호출해도 새 등록을 지우지 않는다. 실패한 시도와 만료된 주소, 철회한 샘플은 기존 30초 주기 정리 작업에서 객체와 화자 특징을 삭제한다. 미리 서명한 주소로 늦게 올라온 객체도 만료 후 다시 삭제한다. 저장소·모델 연결 장애 때는 재시도한다.
5. 임시 자동 등록 ID는 다른 방, 개인 미리 듣기·연결·삭제, 새 입장에 쓰지 않는다. 자동 등록 동의를 개인 샘플 적용에 재사용하지 않는다. 만료되거나 교체된 방 토큰은 401이다.

### 직접 녹음한 샘플의 적용과 보관

직접 녹음한 샘플의 복제 변경은 위 PUT으로 보낸다. [R034 통화 설정](p0/auth-profile-call.md#patch-roomsroom_idparticipantsmesettings)은 복제 필드를 받지 않는다. 방 조회 응답과 Redis의 `voice_clone_on`은 유지한다.

- 켤 때는 본인 소유의 준비된 `voice_sample_id`와 `voice_clone_on=true`를 보낸다. 기존 목소리 동의가 없으면 사용자가 명시적으로 동의한 경우에만 `grant_voice_consent=true`를 보낸다. 미동의·미준비는 409, ID 누락은 422다.
- [복제 끄기](../../contracts/voice/disable.request.json)에 `voice_sample_id`를 보내면 현재 샘플과 일치할 때만 끈다. 다른 탭이 교체한 경우 변경 없이 현재 상태를 반환한다. ID를 생략하거나 null로 보내면 기존처럼 현재 목소리를 끈다. 임시 자동 등록은 수집 중에도 위 DELETE처럼 해제한다. 직접 녹음한 샘플과 등록이 완료된 회원의 계정 목소리는 유지한다.
- 복귀로 방 토큰이 교체되면 이전 탭에서 지연된 켜기·끄기 요청은 401 `ROOM_TOKEN_INVALID`로 거절한다. 해당 요청에 따른 설정 변경과 동의 이력은 저장하지 않는다.
- 게스트의 직접 녹음은 방에 연결되지 않으면 발급 후 1시간, 연결되면 마지막 연결 방이 빌 때까지 보관한다. 계정 저장 도입 전의 임시 회원 샘플은 발급 후 1시간과 마지막 연결 방 종료 중 늦은 시점에 정리한다. 서버는 자동 만료를 사용자 동의 철회로 기록하지 않는다.
- PP-13에서 목소리 동의를 철회하면 이전 샘플 ID를 같은 트랜잭션에서 삭제 대상으로 기록한다. 해당 샘플은 모든 방에서 즉시 재사용을 막고 30초 주기 작업으로 S3에서 삭제한다. 저장소 장애 시 다시 시도한다. 배포 버킷의 1일 수명 주기는 별도로 적용된다.

## 통화 중 워커 C → GPU

서버 A는 등록·미리 듣기, 동의와 소유권 확인, 회원 특징 복호화, 게스트의 등록 화자 이름 조회 또는 S3 읽기 주소 발급을 맡는다. 번역문과 합성음은 C와 GPU 사이에서만 전달한다. A의 등록용 모델 HTTP 동시 요청 한도는 통화에 적용되지 않는다.

두 내부 요청에서 `room_id`, `participant_id`는 공백뿐인 값이 아닌 1~128자 문자열이다. `voice_sample_id`는 1~128자 문자열이며 검사만 할 때는 `null`로 보낼 수 있다. 참조 응답은 `voice: string` 또는 `ref_audio: string` 한 키만 포함한다. 만료·누락된 참조를 빈 문자열로 대체하지 않는다.

[Qwen 스트리밍 요청](../../ai-worker/interpretation/stages/qwen_speech.py)은 다음 값을 사용한다. 통화 중 C가 GPU에 보내는 복제 요청에는 원음 분석값과 방 토큰을 넣지 않는다.

| 필드 | 타입 | 현재 복제 요청의 값 |
|---|---|---|
| `task_type`, `input`, `language` | string | `Base`, 공백뿐인 값이 아닌 번역문 1~512자, 언어명 `Korean`·`English`·`Japanese`·`Chinese` |
| `speaker_embedding` | number[] | 회원의 유한한 float32 2,048개. 0으로만 된 벡터는 거절하고 입력은 세 종류 중 하나만 사용한다. |
| `voice` 또는 `ref_audio` | string | 등록명 `pp_[a-f0-9]{32}` 또는 서버가 발급한 HTTPS 읽기 주소. 쓰지 않는 키는 생략 |
| `x_vector_only_mode`, `max_new_tokens` | boolean, integer | 각각 `true`, 375토큰. 둘 다 요청에 명시 |
| `response_format`, `stream_format` | string | `pcm`, `audio`. 반환은 24 kHz 모노 PCM16, 최대 1,440,000바이트(30초) |

[기본음 요청](../../contracts/voice/default.request.json)은 같은 길이·언어·토큰 한도에 `task_type="CustomVoice"`와 모델의 기본 화자 이름 `voice: string`을 쓴다. WAV는 `stream=false`, `response_format="wav"`다. PCM 스트리밍은 `stream=true`, `response_format="pcm"`, `stream_format="audio"`다. 기본음에 `ref_audio`나 `x_vector_only_mode`를 넣지 않는다.

1. C가 A의 `POST /internal/voice-clones/check`에 [화자](../../contracts/voice/check.request.json)를 보내면 A는 재실·AI 동의와 복제 자격을 확인한다. 샘플 ID가 null이면 재실·AI 동의만 확인한다. 정상은 204, 퇴장·AI 미동의는 403, 복제 불가는 409다.
2. C는 `POST /internal/voice-clones/reference`에 같은 화자를 보낸다. A는 복제 자격을 확인하고 회원은 `x_vector_f32le` 하나(리틀 엔디언 float32 8,192바이트의 Base64), 임시 샘플은 [등록 화자 이름](../../contracts/voice/profile.response.json) 또는 [15초짜리 읽기 주소](../../contracts/voice/reference.response.json)를 200, `Cache-Control: no-store`로 보낸다. 두 요청에만 A용 워커 토큰을 실어 보낸다. 기존 `/internal/voice-clones/synthesize`는 제거했다.
3. 회원은 C가 특징을 복원해 `speaker_embedding`으로 합성한다. 영구 저장하거나 로그에 쓰지 않는다. 게스트는 등록 모드에서는 [화자 이름](../../contracts/voice/synthesize.profile.request.json), 기존 모드에서는 [원본 주소](../../contracts/voice/synthesize.request.json)를 `VOICE_CLONE_URL`로 보낸다. 여러 입력을 동시에 받으면 거절한다. 등록 모드는 첫 미리 듣기 때 L40S에서 특징을 추출한다. 통화 중 S3 조회는 생략하며 동일 모델 워커의 화자 캐시가 비어 있으면 등록된 녹음으로 특징을 다시 추출할 수 있다. 모델은 24 kHz 모노 PCM16을 스트리밍한다. 워커는 조각 전달 전 권한을 다시 확인한다. 첫 조각을 넘긴 뒤 실패하면 남은 조각을 버리고 같은 문장을 다시 합성하지 않는다.
4. 모델이 정상 PCM 응답을 열기 전까지만 기본음 합성 시간을 따로 남긴다. 응답 헤더를 확인하면 첫 음성이 늦어져도 발화 마감까지 기다린다. 마감이 지나면 `TTS_TIMEOUT`으로 끝낸다. 복제가 꺼졌거나 첫 조각 전 복제 실패 시 남은 시간 안에서 [CustomVoice 요청](../../contracts/voice/default.request.json)을 `VOICE_DEFAULT_URL`로 한 번만 보낸다. PP-17에 `clones.speech.fetch_wav`를 넘기면 기본음 WAV를 받아 음량을 조절한다. 기본음에는 샘플·녹음 주소를 보내지 않는다.
5. 권한 확인은 건당 최대 150ms이며 발화의 남은 기한 안에서만 기다린다. 연결 실패·확인 시간 초과·5xx·워커 인증 실패(401)로 복제 허용을 확인하지 못하면 기본음만 시도한다. 전체 기한이 지나면 `TTS_TIMEOUT`을 반환한다.
6. 서버 A의 `/check` 또는 `/reference`가 403을 반환하면 해당 화자의 복제음과 기본음 합성을 중단한다. [발화 시작 시 연결한 `guard_original`](../PP-22.md#pp-151719-연결-예시)은 대기 중인 원음과 새 원음의 재송출도 차단한다. 403 이후에 시작한 `/check`에서 204를 받아야 차단을 풀며, 이후에 시작한 발화만 원음으로 대체할 수 있다. 409는 복제만 불가능하다는 뜻이다. 실시간 원음 통화는 유지한다.

모델 API는 [vLLM-Omni Speech API](https://docs.vllm.ai/projects/vllm-omni/en/latest/serving/speech_api/)의 `stream_format=audio`를 지원해야 한다. 주소 방식에만 GPU에서 S3 서울 리전 버킷으로 HTTPS 접근이 필요하다. 모델 입력·서명 주소·인증 헤더를 로그로 남기지 않는다. [배포 설정과 재생기 연결 예시](../PP-22.md)를 참고한다.
