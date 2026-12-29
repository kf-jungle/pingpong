---
owner: 소희
coverage: 구현 경로
---
# 목소리 샘플 등록과 삭제

[연결된 책임과 안건](../../generated/dependencies.md#voice)

등록한 목소리를 본인만 선택할 수 있게 한다. 일반 파일 첨부와는 사용 목적과 삭제 조건이 다르다.

## 처리 흐름

본인 세션으로 등록 요청을 보내고 발급된 서명 URL로 S3에 직접 업로드한다. 녹음 검증과 미리 듣기 후 [방 적용](access.md)을 별도로 요청한다. 삭제 시 재사용 차단과 저장소 정리 시점을 구분한다.

## 어디까지 바꿀 수 있나

소희는 샘플 품질 검사와 등록 UX를 맡는다. 등록 성공을 통화 복제 동의로 해석하지 않는다. 합성 입력 규격은 [모델](model.md)에서 확인한다.

## 함께 확인할 장면

다른 사용자 샘플 선택을 거절한다. 삭제 직후 기존 방과 다른 방에서 재선택하지 못해야 한다. 실제 사용자 녹음이나 읽기 주소를 예시에 넣지 않는다.

## 구현과 근거

[VoiceSampleService.java](../../../backend/src/main/java/com/pingpong/api/voice/VoiceSampleService.java) · [voiceApi.ts](../../../frontend/src/features/voice/voiceApi.ts) · [VoiceSampleTests.java](../../../backend/src/test/java/com/pingpong/api/voice/VoiceSampleTests.java) · [create.response.json](../../../contracts/voice/create.response.json) · [voice-sample.md](../../api/voice-sample.md)
