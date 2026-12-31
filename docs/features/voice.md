# 목소리와 합성·재생

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="voice"></a>

## 목소리 샘플 등록과 삭제

[통화 중 한 번만 등록하는 설계와 검증](../PP-144.md)

[소희](../guide/responsibilities.md#소희) · 구현 경로

- **전달**　[V08 샘플 ID · 소희](../agreements/README.md#v08)

등록한 목소리를 본인만 선택할 수 있게 한다. 일반 파일 첨부와는 사용 목적과 삭제 조건이 다르다. 본인 세션으로 등록 요청을 보내고 발급된 서명 URL로 S3에 직접 업로드한다. 녹음 검증과 미리 듣기 후 [방 적용](#voice-access)을 별도로 요청한다. 삭제 시 재사용 차단과 저장소 정리 시점을 구분한다.

**책임과 인계**　소희는 샘플 품질 검사와 등록 UX를 맡는다. 등록 성공을 통화 복제 동의로 해석하지 않는다. 합성 입력 규격은 [모델](#voice-model)에서 확인한다.

**검증**　다른 사용자 샘플 선택을 거절한다. 삭제 직후 기존 방과 다른 방에서 재선택하지 못해야 한다. 실제 사용자 녹음이나 읽기 주소를 예시에 넣지 않는다.

[VoiceSampleService.java](../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleService.java) · [voiceApi.ts](../../frontend/src/features/voice/voiceApi.ts) · [VoiceSampleTests.java](../../backend/src/test/java/com/pingpong/api/voice/VoiceSampleTests.java) · [create.response.json](../../contracts/voice/create.response.json) · [voice-sample.md](../api/voice-sample.md)

<a id="voice-access"></a>

## 복제 권한과 기본 목소리

[소희](../guide/responsibilities.md#소희) · 구현 경로

- **받음**　[E08 복제 동의 · 영민](../agreements/README.md#e08) / [V08 샘플 ID · 소희](../agreements/README.md#v08)
- **전달**　[V09 음색 ID · 영민](../agreements/README.md#v09) / [V15 복제 허용 · 지호](../agreements/README.md#v15)
- **분담**　[V18 지호의 통화 설정과 소희의 복제 변경](../agreements/README.md#v18)
- **합의** [A1 철회 경합](../guide/entry.md#a1)　**문서 정리** [C1 복제 설정](../guide/voice.md#c1)

통화에 사용할 음색을 결정한다. 선택한 샘플이 있어도 참여 상태·동의·권한을 충족해야 한다. 방 토큰으로 전용 PUT을 호출한다. 통역 워커는 서버 A에서 사용 가능 여부를 확인하고 화자별 기본음 또는 복제음을 선택한다. 동의·삭제·퇴장은 일반적인 다음 발화 설정 변경과 다르게 즉시 처리한다.

[권한 확인 명세](../api/voice-sample.md)에서 403은 퇴장 또는 AI 동의 없음이다. 복제음·기본음 합성과 워커의 원음 재송출을 막는다. 409는 복제만 쓸 수 없는 경우다. 재실·AI 동의 조건을 충족할 때 기본음을 시도할 수 있다. 실시간 원음 통화는 두 경우 모두 따로 관리한다.

**책임과 인계**　소희가 권한과 준비 상태를 확인해 발화별 등록·기본 음색과 복제 실패 시 대체 가능 여부를 결정한다. 영민의 참여자 저장·큐, 지호의 워커가 같은 기준을 써야 한다. R034 초안의 복제 필드와 실제 변경 경로를 혼용하지 않는다.

**검증**　기본음 배정이 재접속으로 바뀌지 않는지 확인한다. 합성 대기 중 철회와 송출 후 철회를 따로 검사한다.

[RoomVoiceController.java](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceController.java) · [RoomVoiceSync.java](../../backend/src/main/java/com/pingpong/api/voice/RoomVoiceSync.java) · [voice.py](../../ai-worker/interpretation/stages/voice.py) · [voice_clone.py](../../ai-worker/interpretation/stages/voice_clone.py) · [bind.request.json](../../contracts/voice/bind.request.json) · [test_voice_clone.py](../../ai-worker/tests/test_voice_clone.py) · [voice-sample.md](../api/voice-sample.md)

<a id="voice-model"></a>

## TTS 모델과 음성 조각

[소희](../guide/responsibilities.md#소희) · 구현 경로

- **받음**　[V10 요청·마감 · 영민](../agreements/README.md#v10)
- **전달**　[V11 음성 조각·실패 · 영민](../agreements/README.md#v11)
- **실험** [C2 재시도](../guide/voice.md#c2)

번역문과 허용된 음색을 받아 재생 가능한 음성 조각을 돌려준다. 모델 개선은 여기서 시작한다. 서버 C가 등록 화자 정보 또는 허용된 참조를 확인한 뒤 모델을 호출한다. 모델 출력은 24 kHz 모노 PCM16이다. [권한 확인](#voice-access)을 먼저 통과해야 한다. 첫 음성 조각 전 복제에 실패하면 남은 시간 안에서 기본음을 시도할 수 있다. 조각 전달이 시작된 뒤에는 같은 문장을 다시 합성하지 않는다.

**책임과 인계**　모델·버퍼·추론 최적화는 소희가 주도한다. 영민과는 입력 식별자, PCM 형식, 첫 조각 이후 오류의 의미를 맞춘다. 지호의 발화 마감과 기존 권한 확인을 우회하지 않는다.

**검증**　첫 조각 전 실패, 도중 실패, 사용자 철회를 분리한다. 기본음 요청에는 샘플 정보가 없어야 한다. 성능 비교 시 모델의 첫 조각과 청자 기기 첫 소리를 구분한다.

- **기존 테스트**　[첫 조각 전 시간 초과](../../ai-worker/tests/test_voice_clone.py#L248) · [첫 조각 전달 후 동의 철회](../../ai-worker/tests/test_voice_clone.py#L431)
- **별도 재현**　첫 PCM 조각을 보낸 직후 통신을 끊고 [전송 여부 검사](../../ai-worker/interpretation/stages/voice_clone.py#L334)와 [기본음 분기](../../ai-worker/interpretation/stages/voice_clone.py#L344)를 확인한다. 같은 발화의 기본음 요청은 0회여야 한다. C2에서 실험할 값은 첫 조각 전 대기 시간이다.

[qwen_speech.py](../../ai-worker/interpretation/stages/qwen_speech.py) · [qwen_voice.py](../../ai-worker/interpretation/stages/qwen_voice.py) · [voice_clone.py](../../ai-worker/interpretation/stages/voice_clone.py) · [default.request.json](../../contracts/voice/default.request.json) · [test_qwen_voice.py](../../ai-worker/tests/test_qwen_voice.py) · [voice-sample.md](../api/voice-sample.md)

<a id="playback-request"></a>

## 합성 요청과 실패 처리

[영민](../guide/responsibilities.md#영민) · 구현 경로

- **받음**　[V07 번역문 · 상철](../agreements/README.md#v07) / [V09 음색 ID · 소희](../agreements/README.md#v09) / [V16 발화 마감 · 지호](../agreements/README.md#v16)
- **전달**　[V10 요청·마감 · 소희](../agreements/README.md#v10)
- **합의** [B2 긴급·취소](../guide/speech.md#b2)　**실험** [C2 재시도](../guide/voice.md#c2)

상철의 번역 결과와 소희의 음색 정보를 연결하고, 지호가 정한 시간 안에서 합성 결과를 큐로 넘긴다. RoomPlayback.submit은 해당 언어의 청자를 확인하고 음색을 선택한다. create_voice_playback은 복제 호출과 기본음 함수를 연결한다. 대체 원음과 재생 순서는 재생기에서 관리한다.

**책임과 인계**　영민은 소희의 음색 결정을 적용하고 남은 시간 안에서 허용된 재호출을 실행한다. 기본음 대체를 모델과 호출부 양쪽에서 중복 수행하지 않는다. 첫 조각 이후 동작과 전체 마감을 바꾸려면 입출력 규칙을 다시 확인한다.

**검증**　같은 언어의 두 청자에게 한 발화가 전달될 때 중복 요청을 확인한다. 복제 실패가 기본음 실패로 이어져도 같은 차례의 대체 원음은 한 번만 전달한다.

[voice_playback.py](../../ai-worker/interpretation/voice_playback.py) · [tts.py](../../ai-worker/interpretation/stages/tts.py) · [playback.py](../../ai-worker/interpretation/playback.py) · [test_voice_playback.py](../../ai-worker/tests/test_voice_playback.py) · [tts.request.json](../../contracts/stages/tts.request.json) · [tts-room-functions.md](../api/tts-room-functions.md)

<a id="playback"></a>

## 청자별 재생과 취소

[영민](../guide/responsibilities.md#영민) · 구현 경로

- **받음**　[V11 음성 조각·실패 · 소희](../agreements/README.md#v11) / [V12 재생 순서 · 지호](../agreements/README.md#v12)
- **전달**　[V13 통역 트랙 · 지호](../agreements/README.md#v13) / [N15 재생 시점 · 지호](../agreements/README.md#n15)
- **합의** [B2 긴급·취소](../guide/speech.md#b2)　**실험** [C2 재시도](../guide/voice.md#c2)　**공동 검증** [C3 원음 복구](../guide/recovery.md#c3) · [D1 지연](../guide/speech.md#d1)

합성 결과를 공유하더라도 누가 무엇을 들을지는 청자마다 결정한다. 재생기는 발화 시작 시 청자를 기록한다. 같은 화자의 앞말을 유지하면서 다른 화자는 동시에 들릴 수 있다. 청자 재접속 시 해당 청자의 이전 대기열을 비운다. 같은 화자의 직전 발화 취소와 청자 한 명의 통역 해제는 다른 동작이다.

**책임과 인계**　영민이 큐와 재생 속도, 대체 원음 삽입을 맡는다. 지호가 제공한 발화 ID·청자·원음 청취 상태를 사용하고 영민이 지정한 취소 대상에만 적용한다. 긴급 표시가 있다고 현재 재생을 무조건 중단하는 규칙은 없다.

**검증**　P2와 P3가 같은 영어 합성을 기다릴 때 P2만 통역을 끈다. P3의 재생을 보존한다. 다른 화자의 발화를 취소하지 않는다.

[playback.py](../../ai-worker/interpretation/playback.py) · [playout.py](../../ai-worker/interpretation/playout.py) · [test_pending_playback.py](../../ai-worker/tests/test_pending_playback.py) · [test_utterance_playback.py](../../ai-worker/tests/test_utterance_playback.py) · [tts-playback.md](../tts-playback.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.

[오디오 설정 설계와 검증 (PP-84)](PP-84.md)

[자동 소음 보정 설계와 검증 (PP-85)](PP-85.md)
