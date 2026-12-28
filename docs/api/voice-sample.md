# 목소리 등록과 통화 합성 (PP-22)

## 설정과 보관

브라우저 API의 공통 접두사는 `/api/v1`이다. 등록은 본인 세션으로, 방 설정은 해당 방의 `room_token`으로 요청한다.

| 요청 | 결과 |
|---|---|
| `POST /voice-samples` | [등록 요청](../../contracts/voice/create.request.json)으로 5분간 유효한 [업로드 주소](../../contracts/voice/create.response.json)를 받는다. 브라우저에서 S3로 직접 PUT한다. |
| `POST /voice-samples/{id}/recognize` | [세 구간의 표본 수](../../contracts/voice/recognize.request.json)를 검증한 뒤 [인식 결과](../../contracts/voice/recognize.response.json)를 반환한다. |
| `POST /voice-samples/{id}/preview` | [동의](../../contracts/voice/preview.request.json)를 확인하고 24 kHz 모노 PCM16 WAV를 반환한다. 성공해도 통화 복제는 자동으로 켜지지 않는다. |
| `GET /voice-samples/{id}/availability` | 본인에게 사용 가능한 샘플이면 204, 만료·삭제·소유자 불일치면 422다. 파일과 읽기 주소는 반환하지 않는다. |
| `GET /rooms/{room_id}/participants/me/voice-sample` | [현재 설정](../../contracts/voice/bind.response.json)을 반환한다. |
| `PUT /rooms/{room_id}/participants/me/voice-sample` | [선택 요청](../../contracts/voice/bind.request.json)을 적용하고 GET과 같은 형태로 반환한다. |
| `DELETE /voice-samples/{id}` | 즉시 사용을 차단하고 방 연결과 목소리 동의를 해제한다. 삭제에 성공하면 204다. |

복제 변경은 위 PUT으로 보낸다. R034의 `PATCH settings` 요청에서 복제 필드를 제거하는 작업은 지호 담당이다. 방 조회 응답과 Redis의 `voice_clone_on`은 유지한다.

- 켤 때는 본인 소유의 준비된 `voice_sample_id`와 `voice_clone_on=true`를 보낸다. 기존 목소리 동의가 없으면 사용자가 명시적으로 동의한 경우에만 `grant_voice_consent=true`를 보낸다. 미동의·미준비는 409, ID 누락은 422다.
- 끌 때는 `{"voice_clone_on":false}`를 보낸다. 녹음과 동의는 유지한다.
- 복귀로 방 토큰이 교체되면 이전 탭에서 지연된 켜기·끄기 요청은 401 `ROOM_TOKEN_INVALID`로 거절한다. 해당 요청에 따른 설정 변경과 동의 이력은 저장하지 않는다.
- 방에 연결되지 않은 샘플은 발급 후 1시간, 연결된 게스트 샘플은 마지막 연결 방이 빌 때까지 보관한다. 회원 샘플은 발급 후 1시간과 마지막 연결 방 종료 중 늦은 시점에 정리한다. 서버는 자동 만료를 사용자 동의 철회로 기록하지 않는다.
- PP-13에서 목소리 동의를 철회하면 이전 샘플 ID를 같은 트랜잭션에서 삭제 대상으로 기록한다. 해당 샘플은 모든 방에서 즉시 재사용을 막고 30초 주기 작업으로 S3에서 삭제한다. 저장소 장애 시 다시 시도한다. 배포 버킷의 1일 수명 주기는 별도로 적용된다.

## 통화 중 워커 C → GPU

서버 A는 등록·미리 듣기, 동의와 소유권 확인, 등록 화자 이름 조회 또는 S3 읽기 주소 발급을 맡는다. 번역문과 합성음은 C와 GPU 사이에서만 전달한다. A의 등록용 모델 HTTP 동시 요청 한도는 통화에 적용되지 않는다.

1. C가 A의 `POST /internal/voice-clones/check`에 [화자](../../contracts/voice/check.request.json)를 보내면 A는 재실·AI 동의와 복제 자격을 확인한다. 샘플 ID가 null이면 재실·AI 동의만 확인한다. 정상은 204, 퇴장·AI 미동의는 403, 복제 불가는 409다.
2. C는 `POST /internal/voice-clones/reference`에 같은 화자를 보낸다. A는 복제 자격을 확인하고 [등록 화자 이름](../../contracts/voice/profile.response.json) 또는 [15초짜리 읽기 주소](../../contracts/voice/reference.response.json)를 200, `Cache-Control: no-store`로 보낸다. 두 요청에만 A용 워커 토큰을 실어 보낸다. 기존 `/internal/voice-clones/synthesize`는 제거했다.
3. C가 등록 모드에서는 [화자 이름](../../contracts/voice/synthesize.profile.request.json), 기존 모드에서는 [원본 주소](../../contracts/voice/synthesize.request.json)를 `VOICE_CLONE_URL`로 보낸다. 두 입력을 동시에 받으면 거절한다. 등록 모드는 첫 미리 듣기 때 L40S에서 특징을 추출한다. 통화 중 S3 조회는 생략하며 동일 모델 워커의 화자 캐시가 비어 있으면 등록된 녹음으로 특징을 다시 추출할 수 있다. 모델은 24 kHz 모노 PCM16을 스트리밍한다. 워커는 조각 전달 전 권한을 다시 확인한다. 첫 조각을 넘긴 뒤 실패하면 남은 조각을 버리고 같은 문장을 다시 합성하지 않는다.
4. 모델이 정상 PCM 응답을 열기 전까지만 기본음 합성 시간을 따로 남긴다. 응답 헤더를 확인하면 첫 음성이 늦어져도 발화 마감까지 기다린다. 마감이 지나면 `TTS_TIMEOUT`으로 끝낸다. 복제가 꺼졌거나 첫 조각 전 복제 실패 시 남은 시간 안에서 [CustomVoice 요청](../../contracts/voice/default.request.json)을 `VOICE_DEFAULT_URL`로 한 번만 보낸다. PP-17에 `clones.speech.fetch_wav`를 넘기면 기본음 WAV를 받아 음량을 조절한다. 기본음에는 샘플·녹음 주소를 보내지 않는다.
5. 권한 확인은 건당 최대 150ms이며 발화의 남은 기한 안에서만 기다린다. 연결 실패·확인 시간 초과·5xx·워커 인증 실패(401)로 복제 허용을 확인하지 못하면 기본음만 시도한다. 전체 기한이 지나면 `TTS_TIMEOUT`을 반환한다.
6. 서버 A의 `/check` 또는 `/reference`가 403을 반환하면 해당 화자의 복제음과 기본음 합성을 중단한다. [발화 시작 시 연결한 `guard_original`](../PP-22.md#pp-151719-연결-예시)은 대기 중인 원음과 새 원음의 재송출도 차단한다. 403 이후에 시작한 `/check`에서 204를 받아야 차단을 풀며, 이후에 시작한 발화만 원음으로 대체할 수 있다. 409는 복제만 불가능하다는 뜻이다. 실시간 원음 통화는 유지한다.

모델 API는 [vLLM-Omni Speech API](https://docs.vllm.ai/projects/vllm-omni/en/latest/serving/speech_api/)의 `stream_format=audio`를 지원해야 한다. 주소 방식에만 GPU에서 S3 서울 리전 버킷으로 HTTPS 접근이 필요하다. 모델 입력·서명 주소·인증 헤더를 로그로 남기지 않는다. [배포 설정과 재생기 연결 예시](../PP-22.md)를 참고한다.
