# 인식과 번역

[합의 이력](#history) · [전체 기능](README.md) · [연결 표](../agreements/README.md) · [열린 안건](../guide/issues.md)

<a id="interpretation"></a>

## 워커의 발화와 언어 분배

[지호](../guide/responsibilities.md#지호) · 구현 경로

- **받음**　[E07 방 설정 · 영민](../agreements/README.md#e07) / [V02 인식 결과 · 상철](../agreements/README.md#v02) / [V03 긴급·취소 결과 · 영민](../agreements/README.md#v03) / [V05 용어집 적용 · 상철](../agreements/README.md#v05) / [V15 복제 허용 · 소희](../agreements/README.md#v15)
- **전달**　[V03 확정 원문·직전 후보 · 영민](../agreements/README.md#v03) / [V04 번역 요청 · 상철](../agreements/README.md#v04) / [V12 재생 순서 · 영민](../agreements/README.md#v12) / [V14 통역 상태 · 소희](../agreements/README.md#v14) / [V16 발화 마감 · 영민](../agreements/README.md#v16)
- **합의** [A1 철회 경합](../guide/entry.md#a1) · [B2 긴급·취소](../guide/speech.md#b2) · [B3 용어 적용](../guide/terms.md#b3)　**실험** [C2 재시도](../guide/voice.md#c2)　**공동 검증** [C3 원음 복구](../guide/recovery.md#c3)

통역 흐름과 장애 복구를 조율한다. 화자의 말 한 건은 같은 목표 언어를 쓰는 청자끼리 번역 결과를 공유한다. 사람의 마이크만 구독한다. 발화 시작 때 참여자·언어·용어집을 고정하고 종료 시 순번을 부여한다. 대상 언어를 집합으로 만들고 해당하지 않는 언어는 건너뛴다. 번역 전에 [긴급·취소 판별](PP-43.md)을 부르고 말끝이 확인된 뒤 대상 발화만 취소한다. 화자가 나가면 처리 중 작업과 재생을 취소한다.

**책임과 인계**　지호가 말끝·대상·마감·원음 대체 조건을 관리한다. [인식](#interpretation-recognition)과 [번역](#interpretation-translation)은 상철의 결과를 사용하고 [재생](voice.md#playback)은 영민의 큐를 호출한다. 모델별 오류 해석은 각 단계에서 한다.

**검증**　P1이 한국어로 말하고 P2·P3는 영어, P4는 일본어로 듣는다. 번역은 영어·일본어 각각 한 번이다. P2의 통역 해제가 P3의 재생을 중단하지 않아야 한다.

[worker.py](../../ai-worker/interpretation/worker.py) · [dispatch.py](../../ai-worker/interpretation/dispatch.py) · [room_state.py](../../ai-worker/interpretation/room_state.py) · [listener_tracks.py](../../ai-worker/interpretation/listener_tracks.py) · [test_worker_recovery.py](../../ai-worker/tests/test_worker_recovery.py) · [speech.md](../guide/speech.md)

<a id="interpretation-endpoint"></a>

## 말끝 판단과 발화 ID

[지호](../guide/responsibilities.md#지호) · 일부 연결

- **받음**　[V01 마이크 · 지호](../agreements/README.md#v01)
- **전달**　[V02 인식 요청 · 상철](../agreements/README.md#v02)
- **실험** [B1 말끝](../guide/speech.md#b1)

짧은 호흡으로 끊긴 부정문을 명령문으로 먼저 보내지 않도록 발화 경계를 판단한다. 현재 워커는 최소 무음 0.5초와 20초 강제 분할을 사용하고 최종 인식만 요청한다. 0.5초를 기다리는 동안 놀지 않도록 무음 0.2초에 [인식과 번역을 미리 시작](../../ai-worker/interpretation/design.md)하고, 말이 이어지면 그 결과를 버린다. 미완성 문장 판별 함수가 있지만 현재 워커는 호출하지 않는다. 설계안의 중간 결과 결합·증분 통역은 별도 설계안이다.

**책임과 인계**　무음 임계값은 지호가 비교 실험한다. 상철과 맞출 것은 같은 발화 ID에 대해 중간·최종을 구분하고 늦은 결과를 버리는 규칙이다. 중간값으로 번역을 시작하는 변경은 재생까지 영향을 준다.

**검증**　‘확킬하지 … 마’의 쉼을 바꿔 가며 반대 지시가 먼저 나가는지 관찰한다. 지연은 발화 종료와 실제 첫 재생 시각을 나누어 기록한다.

[worker.py](../../ai-worker/interpretation/worker.py) · [end_of_speech.py](../../ai-worker/interpretation/end_of_speech.py) · [stt.partial.json](../../contracts/stages/stt.partial.json) · [stt.result.json](../../contracts/stages/stt.result.json) · [stt-translation.md](../api/stt-translation.md)

<a id="interpretation-recognition"></a>

## 음성 인식과 지시 판별

[상철](../guide/responsibilities.md#상철) · 인식 / [영민](../guide/responsibilities.md#영민) · 판별 개발안

- **받음**　[V02 인식 요청 · 지호](../agreements/README.md#v02) / [V03 확정 원문·직전 후보 · 지호](../agreements/README.md#v03)
- **전달**　[V02 상철의 원문 · 지호](../agreements/README.md#v02) / [V03 영민의 긴급·취소 결과 · 지호](../agreements/README.md#v03)
- **합의** [B2 긴급·취소](../guide/speech.md#b2)　**실험** [B1 말끝](../guide/speech.md#b1)

발화 음성과 화자 언어를 받아 원문과 인식 결과를 돌려준다. 긴급·취소는 인식이 아니라 워커가 번역 전에 부르는 [판별 함수](../../ai-worker/interpretation/directive.py)가 정한다. 규칙은 한국어와 영어만 지원하고, 그 밖의 언어와 판별에 실패한 말은 일반 번역으로 처리한다([PP-43](PP-43.md)). STT 제공자 설정에 따라 모의 결과 또는 모델 응답을 사용한다. 설정이 켜져 있으면 용어를 힌트로 보낸다. 인식 결과의 is_urgent와 is_cancel은 항상 false이고 워커는 읽지 않는다.

**책임과 인계**　모델·인식 힌트·실패 분류는 상철이 주도한다. 상철이 확정 원문을 돌려주면 지호가 같은 화자의 직전 후보를 제공한다. 영민이 번역 전에 긴급·취소를 각각 판단하고 취소 대상 ID를 정한다. ‘마’라는 말 하나로 앞 발화를 취소하지 않는다.

**검증**　일반·긴급·직전 지시 취소·‘취소하지 말고’ 네 사례를 비교한다. 플래그를 직접 넣어 본 테스트와 실제 음성에서 판별한 결과를 구분한다.

[stt.py](../../ai-worker/interpretation/stages/stt.py) · [config.py](../../ai-worker/interpretation/config.py) · [test_stt_call.py](../../ai-worker/tests/test_stt_call.py) · [stt.result.json](../../contracts/stages/stt.result.json) · [stt-translation.md](../api/stt-translation.md)

<a id="interpretation-translation"></a>

## 게임 문맥과 언어별 번역

[상철](../guide/responsibilities.md#상철) · 구현 경로

- **받음**　[V04 번역 요청 · 지호](../agreements/README.md#v04)
- **전달**　[V07 번역문 · 영민](../agreements/README.md#v07)
- **합의** [B2 긴급·취소](../guide/speech.md#b2)

한 목표 언어에 대한 원문을 번역한다. 화자·대상·방향·금지·순서를 보존한다. 워커가 대상 언어와 시작 시점 용어를 넘긴다. 번역 단계는 해당 언어쌍의 용어를 매칭하고 긴급·취소 신호를 전달한다. 같은 언어의 원음 통과는 워커에서 처리한다.

**책임과 인계**　상철은 영민이 결정한 두 표시를 번역 결과까지 유지하고 금지 표현을 보존한다. 번역 결과의 발화 ID·목표 언어·지시 의미를 바꾸면 지호와 영민의 호출부를 확인한다. 채팅 번역은 별도 API 경로다.

**검증**　용어가 있는 문장과 없는 문장에 같은 방향·금지 지시를 넣고 보존 여부를 비교한다. 한 언어만 실패해도 성공한 언어의 합성을 진행해야 한다.

[translation.py](../../ai-worker/interpretation/stages/translation.py) · [glossary.py](../../ai-worker/interpretation/stages/glossary.py) · [test_translation_call.py](../../ai-worker/tests/test_translation_call.py) · [translation.result.json](../../contracts/stages/translation.result.json) · [stt-translation.md](../api/stt-translation.md)

<a id="glossary"></a>

## 용어집 버전과 오역 교정

[상철](../guide/responsibilities.md#상철) · 일부 연결

- **받음**　[V17 용어집 버전 · 영민](../agreements/README.md#v17)
- **전달**　[V05 용어집 적용 · 지호](../agreements/README.md#v05) / [V06 용어 갱신 · 소희](../agreements/README.md#v06)
- **합의** [B3 용어 적용](../guide/terms.md#b3)

게임·장르·방의 용어를 합치고 새 발화에서 교정 결과를 사용한다. 역번역 요청과 추천은 등록 API의 완료 여부와 별도로 확인한다. 교정 미리보기 후 방에 저장한다. API 서버가 용어집 버전을 반영하고 갱신을 알린다. 워커는 한 발화에 고정된 용어를 인식 힌트와 번역 매칭에 각각 쓴다.

**책임과 인계**　상철이 용어 선택과 충돌 처리를 정한다. 소희는 알림 전달, 영민은 키·저장 규칙, 지호는 발화별 스냅샷 유지를 맡는다. 화면의 저장 성공을 워커 적용 완료로 간주하지 않는다.

방 용어집 화면은 `GET /glossary`로 받은 기본 용어와 방 용어를 한 목록에서 찾고 고친다. [설계와 변경 이력 (PP-56)](PP-56.md)

통역이 이상하게 들리면 청자가 확인을 요청하고, 화자가 역번역을 보고 뜻을 고르면 방 용어집에 저장한다. [설계와 변경 이력 (PP-39)](PP-39.md)

**검증**　발화 도중 용어를 바꾸고 첫 발화와 다음 발화가 각각 단일 버전을 사용하는지 확인한다. 알림 누락 또는 Redis 반영 실패 시나리오도 분리한다.

[RoomTermService.java](../../backend/src/main/java/com/pingpong/api/glossary/RoomTermService.java) · [room_state.py](../../ai-worker/interpretation/room_state.py) · [glossary.py](../../ai-worker/interpretation/stages/glossary.py) · [glossary.json](../../contracts/redis/glossary.json) · [RoomTermRegistrationTests.java](../../backend/src/test/java/com/pingpong/api/glossary/RoomTermRegistrationTests.java) · [terms.md](../guide/terms.md)

<a id="history"></a>

## 합의 이력

[기록 방법](../decisions/README.md#discord) · 기능 이름을 포함한다. 다른 기능과의 약속은 [공유 이력](../agreements/README.md#history)에만 남긴다.
