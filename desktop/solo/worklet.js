class ReceiverInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(512);
    this.offset = 0;
  }
  process(inputs) {
    // 출력 포트는 없다. 원본을 스피커 그래프에 연결하지 않는다.
    const input = inputs[0][0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.frame[this.offset++] = Math.max(
        -32768,
        Math.min(32767, Math.round(input[i] * 32768)),
      );
      if (this.offset === this.frame.length) {
        this.port.postMessage(
          { frame: this.frame, endFrame: currentFrame + i + 1 },
          [this.frame.buffer],
        );
        this.frame = new Int16Array(512);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("receiver-input", ReceiverInput);
