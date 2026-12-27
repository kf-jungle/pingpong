# PP-22 CPU 화자 인코더

이 서비스는 서버 A에서 미리 듣기에 동의한 WAV를 받아 화자 특징만 계산한다. Qwen3-TTS 12Hz 1.7B Base의 화자 인코더를 CPU에 한 번 올린다. 워커 C에는 PyTorch를 설치하지 않는다. 합성 모델의 가중치와 녹음 파일을 이 서비스에 저장할 필요가 없다.

## 실행과 검사

Python 3.12 환경과 [Qwen 체크포인트](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base/tree/fd4b254389122332181a7c3db7f27e918eec64e3)의 로컬 디렉터리를 사용한다. 합성 서버와 같은 모델 리비전이어야 한다. 필요한 파일은 config.json과 speaker_encoder.* 가중치를 포함한 model*.safetensors다. 파일은 Git 작업 폴더 밖에 둔다.

저장소 루트에서 실행한다. CPU 의존성은 통화 워커와 분리한다.

```sh
uv venv --python 3.12 infra/voice_encoder/.venv
. infra/voice_encoder/.venv/bin/activate
uv pip install -r infra/voice_encoder/requirements.txt
export HF_HUB_OFFLINE=1 CUDA_VISIBLE_DEVICES=""
python infra/voice_encoder/check.py /path/to/base
python infra/voice_encoder/server.py /path/to/base
```

기본 주소는 `http://127.0.0.1:8092/embedding`이다. 컨테이너에서는 API 서버 A만 접근하는 격리 네트워크에 바인딩한다. 호스트 포트를 공개하지 않는다. 호스트 간 연결은 인증된 TLS 프록시를 사용하고 본문 기록과 요청 버퍼의 디스크 저장을 끈다. 모델과 인코더 모두 공개 API가 아니다.

- 입력은 POST, `Content-Type: audio/wav`, 16 kHz 모노 PCM16, 2~40초다. 인코더가 24 kHz로 변환한다.
- 출력은 `application/octet-stream`으로 보내는 리틀 엔디언 float32 2,048개(8,192바이트)다. 동시에 한 건만 계산한다. 잘못된 파일은 422, 처리 중이면 503을 반환한다.
- 검사 스크립트는 가상 신호로 재현성·입력 구별·형식 오류를 확인한다. 음색 유사도나 실제 합성 속도를 측정하지 않는다.
- A에서만 `VOICE_ENCODER_URL`을 설정한다. 등록·삭제·보관 조건은 [PP-22 배포 문서](../../docs/PP-22.md)를 따른다.
