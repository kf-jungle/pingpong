// 16 kHz 모노, 40ms 프레임. 400ms씩 검사하고 마지막에는 남은 200ms만 검사한다.
const sampleRate = 16000;
export const frameSamples = 640;
export const collectionLimit = 60;
export const enrollmentSeconds = 3;
const framesPerBlock = 10;
const sampleLength = sampleRate * enrollmentSeconds;
// 상대 발화 알림이 음성보다 늦게 올 수 있다. 앞뒤로 320ms를 비워 둔다.
const guardFrames = 8;

export function measureSpeechFrame(frame: Float32Array) {
  let sum = 0;
  let energy = 0;
  let peak = 0;
  let clipped = 0;
  for (const value of frame) {
    sum += value;
    energy += value * value;
    peak = Math.max(peak, Math.abs(value));
    if (Math.abs(value) >= 0.99) clipped++;
  }
  const mean = sum / frame.length;
  const rms = Math.sqrt(energy / frame.length - mean * mean);
  if (!Number.isFinite(rms) || clipped > 3 || peak > 12 * rms)
    return { noisy: true, rms: 0, voiced: false };
  if (rms < 0.014) return { noisy: false, rms, voiced: false };
  // YIN의 첫 골만 검사한다. 짧은 지연의 상관만 쓰면 저주파 웅웅거림도 통과한다.
  let total = 0;
  let previous = 1;
  for (let lag = 1; lag <= 214; lag++) {
    let difference = 0;
    for (let i = 0; i < 400; i += 2) {
      const delta = frame[i] - frame[i + lag];
      difference += delta * delta;
    }
    total += difference;
    const score = total > 1e-8 ? (difference * lag) / total : 1;
    if (previous < 0.24 && score > previous) {
      // 16 kHz에서 지연 25~213샘플은 약 75~640 Hz다.
      return { noisy: false, rms, voiced: lag - 1 >= 25 };
    }
    previous = score;
  }
  return { noisy: false, rms, voiced: false };
}

export class SpeechSelection {
  private buffer = new Float32Array(sampleLength);
  private held: Float32Array[] = [];
  private block: Float32Array[] = [];
  private skip = 0;
  private written = 0;
  private contiguous = false;

  get seconds() {
    return this.written / sampleRate;
  }

  private fadeOut() {
    if (!this.contiguous) return;
    for (let i = 0; i < 48; i++) this.buffer[this.written - 1 - i] *= i / 48;
    this.contiguous = false;
  }

  push(frame: Float32Array, blocked: boolean): Float32Array | null {
    if (this.written === sampleLength) return null;
    if (blocked || frame.length !== frameSamples) {
      this.held.length = this.block.length = 0;
      this.fadeOut();
      this.skip = guardFrames;
      return null;
    }
    if (this.skip > 0) {
      this.skip--;
      return null;
    }
    this.held.push(frame);
    if (this.held.length <= guardFrames) return null;
    this.block.push(this.held.shift()!);
    const remaining = (sampleLength - this.written) / frameSamples;
    if (this.block.length < Math.min(framesPerBlock, remaining)) return null;
    const segment = this.block;
    this.block = [];
    const stats = segment.map(measureSpeechFrame);
    const levels = stats.map((s) => s.rms);
    if (
      stats.some((s) => s.noisy) ||
      stats.filter((s) => s.voiced).length < Math.ceil(segment.length * 0.4) ||
      levels.filter((level) => level >= 0.014).length <
        Math.ceil(segment.length * 0.7) ||
      Math.max(...levels) < Math.min(...levels) * 1.12
    ) {
      this.fadeOut();
      return null;
    }
    const offset = this.written;
    for (const part of segment) {
      this.buffer.set(part, this.written);
      this.written += frameSamples;
    }
    // 실제로 잘라 붙이는 경계의 3ms만 줄인다. 이어진 말의 모음은 그대로 둔다.
    if (!this.contiguous) {
      for (let i = 0; i < 48; i++) this.buffer[offset + i] *= i / 48;
    }
    this.contiguous = true;
    if (this.written < sampleLength) return null;
    this.fadeOut();
    return this.buffer;
  }

  clear() {
    this.buffer.fill(0);
    this.held.length = this.block.length = 0;
    this.contiguous = false;
    this.written = this.skip = 0;
  }
}
