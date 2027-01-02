declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor,
): void;

// 10ms 음량(RMS)이 이보다 크면 소리가 난 것으로 본다. 임시값이다.
const LOUD = 0.003;
// 낱말 안의 짧은 틈을 끝으로 보지 않게, 이만큼 조용해야 소리가 끝난 것으로 본다. 임시값이다.
const QUIET_SECONDS = 0.06;
const TICK_SECONDS = 0.2;

/** 소리가 시작되고 끝난 때를 `AudioContext` 시각(초)으로 알린다. 소리는 내보내지 않는다. */
class SoundMeterProcessor extends AudioWorkletProcessor {
  private frame = Math.round(sampleRate / 100);
  private relative: number;
  private energy = 0;
  private count = 0;
  private peak = 0;
  private sounding = false;
  private lastLoud = 0;
  private nextTick = 0;
  private closed = false;

  constructor({ processorOptions }: AudioWorkletNodeOptions) {
    super();
    this.relative = processorOptions.relative;
    this.port.onmessage = () => {
      this.closed = true;
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (this.closed) return false;
    const input = inputs[0]?.[0];
    for (let i = 0; i < outputs[0][0].length; i++) {
      const sample = input?.[i] ?? 0;
      this.energy += sample * sample;
      if (++this.count < this.frame) continue;
      this.measure(
        Math.sqrt(this.energy / this.frame),
        currentTime + (i + 1) / sampleRate,
      );
      this.energy = this.count = 0;
    }
    return true;
  }

  private measure(level: number, now: number) {
    // 1.4초에 절반으로 줄어, 방금 하던 말의 크기를 기억한다.
    this.peak = Math.max(level, this.peak * 0.995);
    if (level > Math.max(LOUD, this.peak * this.relative)) {
      if (!this.sounding)
        this.port.postMessage({ now, start: now - this.frame / sampleRate });
      this.sounding = true;
      this.lastLoud = now;
    } else if (this.sounding && now - this.lastLoud >= QUIET_SECONDS) {
      this.sounding = false;
      this.port.postMessage({ now, end: this.lastLoud });
    }
    // 가려진 탭에서는 타이머가 늦어지므로, 기다리는 시간도 이 알림으로 센다.
    if (now >= this.nextTick) {
      this.nextTick = now + TICK_SECONDS;
      this.port.postMessage({ now });
    }
  }
}
registerProcessor("pingpong-sound-meter", SoundMeterProcessor);
