import { NoiseGate } from "./noiseGate";

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor,
): void;

class InputProcessor extends AudioWorkletProcessor {
  private frame = Math.round(sampleRate / 100);
  private buffer = new Float32Array(3 * this.frame);
  private gate = new NoiseGate();
  private position = 0;
  private energy = 0;
  private target = 0;
  private gain = 0;
  private controls: { send: number; manual: number; auto: boolean } | null;

  constructor({ processorOptions }: AudioWorkletNodeOptions) {
    super();
    this.controls = processorOptions;
    this.port.onmessage = ({ data }) => {
      this.controls = data;
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (!this.controls) return false;
    const { send, manual, auto } = this.controls;
    const input = inputs[0]?.[0];
    const output = outputs[0][0];
    if (!send || (!auto && !manual)) {
      if (this.position || this.gain) {
        this.buffer.fill(0);
        this.position = this.energy = this.gain = this.target = 0;
        this.gate = new NoiseGate();
      }
      for (let i = 0; i < output.length; i++)
        output[i] = (input?.[i] ?? 0) * send;
      return true;
    }
    for (let i = 0; i < output.length; i++) {
      const sample = input?.[i] ?? 0;
      // 판정에 필요한 두 프레임보다 10ms 더 늦게 내보내 첫 음절을 보존한다.
      this.gain += (this.target - this.gain) * 0.02;
      output[i] = this.buffer[this.position] * this.gain * send;
      this.buffer[this.position++] = sample;
      this.energy += sample * sample;
      if (this.position % this.frame === 0) {
        this.target = this.gate.next(
          Math.sqrt(this.energy / this.frame),
          manual,
          auto,
        );
        this.energy = 0;
      }
      if (this.position === this.buffer.length) this.position = 0;
    }
    return true;
  }
}
registerProcessor("pingpong-input", InputProcessor);
