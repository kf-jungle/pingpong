// 10ms마다 입력 RMS를 받는다. 수동 모드에서는 자동 판정과 감쇠를 모두 건너뛴다.
export class NoiseGate {
  private history = new Float32Array(100);
  private sorted = new Float32Array(100);
  private index = 0;
  private count = 0;
  private floor = 0.001;
  private previous = 0;
  private hold = 0;
  private protectedFrames = 0;

  get threshold() {
    return Math.max(0.0015, Math.min(0.025, this.floor * 2.2));
  }

  private observe(power: number) {
    this.history[this.index] = power;
    this.index = (this.index + 1) % this.history.length;
    this.count = Math.min(this.count + 1, this.history.length);
    if (this.index % 10 !== 0) return;
    this.sorted.set(this.history);
    this.sorted.sort();
    const start = this.history.length - this.count;
    const low = this.sorted[start + Math.floor(this.count * 0.2)];
    const high = this.sorted[start + Math.floor(this.count * 0.8)];
    // 지속적인 팬 소리를 발화로 오인해도 안정되면 다시 배경으로 학습한다.
    const steady = this.count >= 50 && high <= low * 1.25;
    if (!this.hold || steady || low <= this.floor) {
      this.floor = low;
      this.protectedFrames = 0;
    } else if (++this.protectedFrames >= 40) {
      // 변동이 큰 배경에서도 영구적으로 열린 채 남지 않도록 천천히 복귀한다.
      this.floor = Math.min(low, this.floor * 1.1 + 0.0001);
    }
  }

  next(power: number, manual: number, auto: boolean, tail = power) {
    if (!auto) {
      this.hold = power >= manual ? 18 : Math.max(0, this.hold - 1);
      return this.hold ? 1 : 0;
    }
    this.observe(power);
    const open = this.threshold;
    // 발화 중에는 더 낮은 기준으로 말끝을 보호한다. 배경 수준보다는 높게 유지한다.
    const close =
      this.protectedFrames >= 40
        ? open
        : Math.min(open, Math.max(open * 0.65, this.floor * 1.25));
    // 두 프레임 경계에 걸친 충격음과 급격히 사라지는 잔향은 열지 않는다.
    const onset =
      this.previous >= open &&
      power >= open &&
      tail >= close &&
      power >= this.previous * 0.25;
    if (this.hold ? power >= close : onset) this.hold = 18;
    else if (this.hold) this.hold--;
    this.previous = power;
    return this.hold ? 1 : 0.12;
  }
}
