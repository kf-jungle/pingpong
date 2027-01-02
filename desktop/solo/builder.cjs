// 기존 설치 파일에는 개인 수신 모델을 넣지 않는다. 내부 시험 빌드만 포함한다.
const base = require("../package.json").build;
module.exports = {
  ...base,
  productName: "PingPong PP-165",
  appId: "tech.ping-pong.desktop.preview165",
  // 내부 실행 파일은 이 Mac에서 검증할 수 있는 임시 서명만 사용한다.
  mac: {
    ...base.mac,
    identity: "-",
    extendInfo: {
      NSMicrophoneUsageDescription:
        "직접 선택한 가상 게임 오디오 입력을 읽거나 파티 통화에 사용합니다.",
    },
  },
  extraMetadata: { gamePreview: true },
  directories: { output: "dist/solo" },
  extraResources: [
    { from: "solo/dist/receiver", to: "solo/engine" },
    {
      from: "solo/models",
      to: "solo/models",
      filter: [
        "asr/{LICENSE,tokens.txt,model.int8.onnx}",
        "mt/{LICENSE,config.json,model.bin,sentencepiece.bpe.model,shared_vocabulary.json}",
        "silero_vad.onnx",
        "bandit_v2_speech.onnx",
        "dpdfnet2_48khz_hr.onnx",
        "notices/*.license",
      ],
    },
    { from: "solo/NOTICE.md", to: "solo/NOTICE.md" },
    {
      from: "solo/.venv/lib/python3.12/site-packages",
      to: "solo/licenses",
      filter: [
        "*.dist-info/licenses/**/*",
        "*.dist-info/LICENSE*",
        "*.dist-info/COPYING*",
        "onnxruntime/{LICENSE,ThirdPartyNotices.txt}",
      ],
    },
    {
      from: "solo/build/fast-mac",
      to: "solo/fast",
      filter: ["*.dylib", "LICENSE-pyrnnoise"],
    },
    { from: "solo/RNNoise-COPYING", to: "solo/fast/RNNoise-COPYING" },
    { from: "solo/build/game-speech", to: "solo/game-speech" },
  ],
};
