# 회원 목소리 추출기

회원이 저장에 동의한 녹음 한 건에서 Qwen3-TTS 1.7B Base의 화자 특징을 추출한다. 통화 워커와 분리해 등록 요청이 있을 때만 호출한다. [API와 삭제 조건](../../docs/api/voice-sample.md#회원-계정에-목소리-한-개-등록)을 참고한다.

## 실행

1. 합성 서버에 맞는 Qwen3-TTS 1.7B Base 체크포인트와 토크나이저를 로컬에 준비한다. 별도 Python 3.12 가상 환경에서 `python -m pip install -r requirements.txt`를 실행한다. 모델에 필요한 시스템 라이브러리와 CPU용 PyTorch를 환경에 맞게 설치한다. 등록 전용 프로세스가 기동 시 체크포인트를 불러온 다음 합성 가중치를 해제하므로 메모리 여유를 확인한다.
2. 추출기에 `VOICE_MODEL_DIR`, `VOICE_EMBEDDING_TOKEN`을 주입한다. 토큰은 전용 무작위 값 32자 이상을 쓴다. `HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python server.py`를 실행한다. 기본값은 CPU의 torch 엔진과 127.0.0.1 포트 28004다. 로컬 Mac 검증에는 mlx-audio와 대응하는 MLX 체크포인트를 준비하고 `VOICE_ENGINE=mlx`를 쓴다.
3. API 서버에 `VOICE_EMBEDDING_URL`(같은 네트워크 네임스페이스에서 `http://127.0.0.1:28004/v1/embedding`), 동일한 토큰과 `VOICE_EMBEDDING_KEY`를 주입한다. 다른 호스트나 컨테이너에서는 사설 TLS 경로를 구성한다. 요청 본문 기록, 디스크 버퍼링, 외부 공개를 금지한다. 본문 압축을 사용하지 않는다. 동시에 한 건만 추출하며 혼잡하면 503을 반환한다.
4. 키는 암호학적으로 안전하게 생성한 32바이트를 Base64로 저장한다. 모든 API 인스턴스와 재시작 간에 유지한다. 토큰과 키는 별도의 SecureString으로 관리하며 키는 API 서버에만 제공한다. 값이 없으면 신규 회원 등록을 거부한다. 기존 특징을 재암호화하지 않고 키를 교체하면 기존 계정은 다시 녹음해야 한다.
5. [S3 임시 버킷](../voice-storage.yaml)은 버전 관리와 복제 없이 사용한다. 기존 버전이 유지되는 버킷은 이 삭제 절차에 사용할 수 없다. 운영 전 계정 등록 직후 객체가 사라지고 서명 만료 후 재업로드도 정리되는지 확인한다.

## 검증과 배포

- 추출기 폴더에서 `python -m unittest -v`를 실행한다. 정상 응답은 `application/octet-stream` 8,192바이트이고 `X-Voice-Encoder`는 `qwen3-tts-base-1.7b-v1`이다. 무음·길이 등 녹음 품질은 API에서도 검사한다.
- [Qwen 추출 코드](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/core/models/modeling_qwen3_tts.py)와 [vLLM-Omni 어댑터](https://github.com/vllm-project/vllm-omni/blob/v0.34.0/vllm_omni/entrypoints/openai/tts_adapters/qwen3_tts.py)의 일치 여부를 실제 배포 모델로 확인한다. API 미리 듣기와 워커 스트리밍 양쪽에서 `task_type=Base`, `speaker_embedding`, `x_vector_only_mode=true`를 사용한다. 추출기와 TTS 오류 시 원본을 대신 전달하지 않는다.
- 추출기, 워커, 마이그레이션과 API, 웹 순으로 배포한다. 임시 등록만 지원하는 구형 앱의 회원 신규 등록은 거절된다. 롤백할 때는 신규 등록을 먼저 막고 특징 삭제와 원본 정리 기능을 유지한다. 계정 데이터와 키가 남아 있는 동안 구버전의 원본 기반 처리로 되돌리지 않는다.
