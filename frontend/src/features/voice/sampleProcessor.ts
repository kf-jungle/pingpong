import { collectionLimit, frameSamples } from "./speechSelection";

declare const currentTime: number;
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: typeof AudioWorkletProcessor,
): void;

// 출력을 만들지 않고 등록할 때만 송신 마이크의 한 채널을 읽는다.
class SampleProcessor extends AudioWorkletProcessor {
  private frame = new Float32Array(frameSamples);
  private offset = 0;

  process(inputs: Float32Array[][]) {
    // 화면 스레드가 정지해도 전용 오디오 컨텍스트의 시계로 수집 상한을 지킨다.
    if (currentTime >= collectionLimit) return false;
    const input = inputs[0]?.[0];
    if (input) {
      for (const value of input) {
        this.frame[this.offset++] = value;
        if (this.offset === frameSamples) {
          this.port.postMessage({ at: currentTime, frame: this.frame }, [
            this.frame.buffer,
          ]);
          this.frame = new Float32Array(frameSamples);
          this.offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("pingpong-voice-sample", SampleProcessor);
