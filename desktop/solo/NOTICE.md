# PingPong 개인 통역 시험판의 모델과 소프트웨어

이 시험판은 외부 음성 채팅 수신과 녹화 파일 비교를 위한 내부 검증용 빌드다. 모델별 권리와 이용 조건은 각 제공자의 원문을 따른다. 별도 표시가 없는 모델은 아래 배포본을 그대로 사용한다. 모델 이외의 앱 코드에는 각 소프트웨어의 조건이 적용된다.

## 음성 인식과 번역

- **SenseVoiceSmall** by FunAudioLLM / FunASR, Alibaba Group. [원본 모델](https://huggingface.co/FunAudioLLM/SenseVoiceSmall) · [FunASR Model License v1.1 및 SenseVoiceSmall 설명](https://github.com/QwenAudio/SenseVoice/blob/995f3f014d60436dd3f0272b1cad4daa6a46d35c/MODEL_LICENSE.md). [sherpa-onnx에서 제공한 ONNX int8 변환과 토큰](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/tree/2365baeacb507f821a0c8120fcee3d484dba7a07)을 사용한다. [고지문](models/notices/sense.license)
- **Silero VAD**, Silero Team. [원본 프로젝트](https://github.com/snakers4/silero-vad) · [MIT](models/notices/silero.license). [sherpa-onnx 배포본](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)
- **M2M-100 418M**, Facebook AI Research, Meta. [mydubber.org CTranslate2 int8 변환](https://huggingface.co/mydubber-org/m2m100-418M-ct2-int8/tree/71ff251591f41fa743595db5577a144460d77296) · [MIT](models/mt/LICENSE)

## 게임 혼합음 수신과 녹화 파일 실험

- **Bandit v2**, Karn N. Watcharasupat, Chih-Wei Wu, Iroro Orife. [논문 및 코드](https://github.com/kwatcharasupat/bandit-v2) · [원본 가중치](https://zenodo.org/records/12701995) · [Rostrum Studios 대사 출력용 ONNX 변환](https://huggingface.co/rostrumstudios/bandit-v2/tree/45ebc82c605dd67b730a357ff0917cf1add6e2a6). 제공받은 변환 가중치는 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)이며 가중치 변경 없이 사용한다. 앱에서 구간을 나누고 출력 스펙트럼을 결합한다. [라이선스 원문](models/notices/bandit.license)
- **DPDFNet2 48 kHz HR**, CEVA. [원본 프로젝트](https://github.com/ceva-ip/DPDFNet) · [sherpa-onnx 배포본](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speech-enhancement-models) · [Apache 2.0](models/notices/dpdf.license)

## 실행 환경

[python-sounddevice](https://github.com/spatialaudio/python-sounddevice), [PortAudio](https://www.portaudio.com/), [Python/WinRT](https://github.com/pywinrt/pywinrt), [Electron](https://github.com/electron/electron), [Python](https://www.python.org/psf/license/), [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), [CTranslate2](https://github.com/OpenNMT/CTranslate2), [SentencePiece](https://github.com/google/sentencepiece), [NumPy](https://numpy.org/), [SciPy](https://scipy.org/), [ONNX Runtime](https://github.com/microsoft/onnxruntime)을 사용한다. 음성 출력은 운영체제가 제공하는 로컬 음성을 사용한다. 앱의 통역 엔진은 참여자 음성을 학습하거나 복제하지 않는다.

## 저지연 효과음 처리

[RNNoise](https://github.com/xiph/rnnoise)의 기기 내 음성 검출에 [PyRnNoise 0.4.6](https://pypi.org/project/pyrnnoise/0.4.6/) 휠의 네이티브 라이브러리를 사용한다. 두 라이선스는 빌드의 `solo/fast/RNNoise-COPYING`과 `solo/fast/LICENSE-pyrnnoise`에 동봉한다. 게임 실험에서만 중앙 성분을 조절한다.
