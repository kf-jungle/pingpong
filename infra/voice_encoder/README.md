# 회원 목소리 추출기

회원이 저장에 동의한 녹음 한 건에서 Qwen3-TTS 1.7B Base의 화자 특징을 추출한다. 통화 워커와 분리해 등록 요청이 있을 때만 호출한다. [API와 삭제 조건](../../docs/api/voice-sample.md#회원-계정에-목소리-한-개-등록)을 참고한다.

## 가중치와 실행 환경

등록 서버는 CPU에서 화자 인코더만 생성한다. Qwen3-TTS 1.7B Base의 화자 가중치 76개는 약 1,200만 개의 값으로 구성된다. BF16으로 약 23 MiB, FP32로 약 46 MiB다. Python과 PyTorch, 요청 처리 중 필요한 메모리는 별도다.

- 합성 서버와 같은 버전의 `config.json`과 단일 파일 `model.safetensors`를 읽기 전용으로 마운트한다. `safetensors`로 헤더를 확인한 뒤 `speaker_encoder.*`만 읽는다. 같은 키를 유지한 화자 전용 파일도 사용할 수 있다. 합성 모듈과 음성 토크나이저를 생성하거나 다운로드하지 않는다.
- 24 kHz, 128 멜 채널, 2,048차원의 화자 인코더를 사용한다. 키 누락·추가, 모양 불일치, 지원하지 않는 자료형이 있으면 포트를 열기 전에 기동을 중단한다. 전체 모델을 불러오는 대체 경로는 없다. 분할 체크포인트와 양자화된 화자 가중치는 지원하지 않는다.

## 실행

1. Python 3.12 가상 환경에 CPU용 PyTorch와 호환되는 torchaudio를 설치하고 `python -m pip install -r requirements.txt`를 실행한다. PyTorch 연산 스레드와 동시 추출 요청을 각각 하나로 제한한다. 프로세스 전체의 CPU·메모리 제한은 배포 환경에서 별도로 정한다.
2. 추출기에 `VOICE_MODEL_DIR`(두 파일이 있는 디렉터리), `VOICE_EMBEDDING_TOKEN`을 주입한다. 토큰은 전용 무작위 값 32자 이상을 쓴다. `HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python server.py`를 실행한다. 기본값은 CPU의 torch 엔진과 127.0.0.1 포트 28004다. 선택 사항인 Mac 검증에는 `mlx-audio`(검증 버전 0.6.13), BF16 읽기용 `ml-dtypes`와 MLX 형식의 화자 가중치를 준비하고 `VOICE_ENGINE=mlx`를 쓴다.
3. API 서버에 `VOICE_EMBEDDING_URL`(같은 네트워크 네임스페이스에서 `http://127.0.0.1:28004/v1/embedding`), 동일한 토큰과 `VOICE_EMBEDDING_KEY`를 주입한다. 다른 호스트나 컨테이너에서는 사설 TLS 경로를 구성한다. 요청 본문 기록, 디스크 버퍼링, 외부 공개를 금지한다. 본문 압축을 사용하지 않는다. 동시에 한 건만 추출하며 혼잡하면 503을 반환한다.
4. 키는 암호학적으로 안전하게 생성한 32바이트를 Base64로 저장한다. 모든 API 인스턴스와 재시작 간에 유지한다. 토큰과 키는 별도의 SecureString으로 관리하며 키는 API 서버에만 제공한다. 값이 없으면 신규 회원 등록을 거부한다. 기존 특징을 재암호화하지 않고 키를 교체하면 기존 계정은 다시 녹음해야 한다.
5. [S3 임시 버킷](../voice-storage.yaml)은 버전 관리와 복제 없이 사용한다. 기존 버전이 유지되는 버킷은 이 삭제 절차에 사용할 수 없다. 운영 전 계정 등록 직후 객체가 사라지고 서명 만료 후 재업로드도 정리되는지 확인한다.

## 검증과 배포

- 추출기 폴더에서 `python -m unittest -v`를 실행한다. 작은 테스트용 가중치로 선택 로딩, 형식 검사, 복구와 특징 추출을 확인한다. 해당 엔진이 없는 환경에서는 그 엔진의 검사만 건너뛰므로 엔진별 실행 결과를 확인한다. 정상 응답은 `application/octet-stream` 8,192바이트이고 `X-Voice-Encoder`는 `qwen3-tts-base-1.7b-v1`이다. 무음·길이 등 녹음 품질은 API에서도 검사한다.
- [Qwen 추출 코드](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/core/models/modeling_qwen3_tts.py)와 [vLLM-Omni 어댑터](https://github.com/vllm-project/vllm-omni/blob/v0.34.0/vllm_omni/entrypoints/openai/tts_adapters/qwen3_tts.py)의 일치 여부를 실제 배포 모델로 확인한다. API 미리 듣기와 워커 스트리밍 양쪽에서 `task_type=Base`, `speaker_embedding`, `x_vector_only_mode=true`를 사용한다. 추출기와 TTS 오류 시 원본을 대신 전달하지 않는다.
- 복제용 TTS 서버에 함께 배치할 때는 기동과 등록 중 프로세스 최대 메모리, 호스트 가용 메모리, 등록 503 비율과 요청 시간, 합성 첫 조각 지연을 배치 전후로 비교한다. API의 추출 요청 제한은 6초다. 등록 실패나 합성 지연이 늘어나면 추출기만 분리하고 신규 회원 등록을 중지한다. 체크포인트와 의존성을 복구한 뒤 테스트용 등록과 합성으로 확인하고 재개한다.
- 추출기, 워커, 마이그레이션과 API, 웹 순으로 배포한다. 임시 등록만 지원하는 구형 앱의 회원 신규 등록은 거절된다. 롤백할 때는 신규 등록을 먼저 막고 특징 삭제와 원본 정리 기능을 유지한다. 계정 데이터와 키가 남아 있는 동안 구버전의 원본 기반 처리로 되돌리지 않는다.
