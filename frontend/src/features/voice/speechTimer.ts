import { measureSpeechFrame } from "./speechSelection";

export const targetSpeechMs = 5000;

// 통화용 처리기가 보내는 16 kHz 모노 40ms 프레임을 사용한다.
// 녹음은 그대로 두고, 말소리로 추정한 시간만 센다.
export class SpeechTimer {
  private spokenMs = 0;
  private quietMs = 0;
  private sinceVoicedMs = Infinity;

  push(frame: Float32Array) {
    const { voiced, rms } = measureSpeechFrame(frame);
    this.sinceVoicedMs = voiced ? 0 : this.sinceVoicedMs + 40;
    // 모음 뒤의 짧은 자음도 포함하되 실제로 조용한 구간은 더하지 않는다.
    if (this.sinceVoicedMs <= 120 && rms >= 0.014) {
      this.spokenMs += 40;
      this.quietMs = 0;
    } else {
      this.quietMs += 40;
    }
    return {
      spokenMs: this.spokenMs,
      paused: this.quietMs >= 800,
      done:
        this.spokenMs >= targetSpeechMs ||
        (this.spokenMs >= 4000 && this.quietMs >= 480),
    };
  }
}
