// 10ms 단위로 판정한다. 짧은 충격음이 배경 추정치를 끌어올리지 않도록
// 최근 1초 중 낮은 쪽 20% 지점을 사용한다.
export class NoiseGate {
  private history = new Float32Array(100);
  private sorted = new Float32Array(100);
  private index = 0;
  private count = 0;
  private floor = 0.001;
  private consecutive = 0;
  private hold = 0;
  private manualHold = 0;

  next(power: number, manual: number, auto: boolean) {
    this.history[this.index] = power;
    this.index = (this.index + 1) % this.history.length;
    this.count = Math.min(this.count + 1, this.history.length);
    if (this.index % 10 === 0) {
      this.sorted.set(this.history);
      this.sorted.sort();
      this.floor = this.sorted[100 - this.count + Math.floor(this.count / 5)];
    }
    // 연속 발화를 배경으로 학습해도 보통 크기의 말은 통과시킨다.
    const limit = Math.max(0.0015, Math.min(0.025, this.floor * 2.2));
    this.consecutive = power >= limit ? this.consecutive + 1 : 0;
    this.hold = this.consecutive >= 2 ? 18 : Math.max(0, this.hold - 1);
    this.manualHold = power >= manual ? 18 : Math.max(0, this.manualHold - 1);
    if (!this.manualHold) return 0;
    // 약한 첫소리와 낮은 목소리를 완전히 끊지 않는다.
    return auto && !this.hold ? 0.12 : 1;
  }
}
