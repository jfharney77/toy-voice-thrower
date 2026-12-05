// Output safety stage. Three parts, in order:
//  1. a slow loudness cap that turns sustained loud input down,
//  2. a look-ahead peak limiter that never lets a peak past the ceiling,
//  3. a hard clip at the ceiling as a mathematical guarantee.
// Non-finite input samples are replaced with silence and counted.

export const DEFAULT_CEILING_DB = -12;
export const DEFAULT_RMS_CAP_DB = -20;

export class Limiter {
  constructor(sampleRate, { ceilingDb = DEFAULT_CEILING_DB, rmsCapDb = DEFAULT_RMS_CAP_DB, lookaheadMs = 3, releaseMs = 100 } = {}) {
    this.sampleRate = sampleRate;
    this.ceiling = Math.pow(10, ceilingDb / 20);
    // Aim a little under the cap so the settled level is at or below it.
    this.rmsTarget = Math.pow(10, rmsCapDb / 20) * 0.97;
    this.L = Math.max(2, Math.round((sampleRate * lookaheadMs) / 1000));
    this.releaseCoef = 1 - Math.exp(-1 / ((releaseMs / 1000) * sampleRate));
    this.powerCoef = 1 - Math.exp(-1 / (0.2 * sampleRate));

    const L = this.L;
    this.delay = new Float32Array(L); // signal delay of L-1 samples (index wraps at L-1)
    this.dq = new Float64Array(L + 1); // monotonic deque of required gains
    this.dqIdx = new Float64Array(L + 1);
    this.box = new Float64Array(L);
    this.faults = 0;
    this.clips = 0; // samples the hard clip had to catch; should stay 0
    this.reset();
  }

  get latencySamples() {
    return this.L - 1;
  }

  reset() {
    this.delay.fill(0);
    this.box.fill(1);
    this.boxSum = this.L;
    this.boxPos = 0;
    this.delayPos = 0;
    this.head = 0;
    this.tail = 0;
    this.count = 0;
    this.n = 0;
    this.rel = 1;
    this.power = 0;
    this.sinceResum = 0;
  }

  process(input, output, n = input.length) {
    const L = this.L;
    const D = L - 1;
    const cap = L + 1;
    const { ceiling, dq, dqIdx, box, delay } = this;
    const target2 = this.rmsTarget * this.rmsTarget;
    for (let i = 0; i < n; i++) {
      let x = input[i];
      if (!(x - x === 0)) {
        // NaN or Infinity
        x = 0;
        this.faults++;
      }

      // 1. Slow loudness cap.
      this.power += (x * x - this.power) * this.powerCoef;
      if (this.power < 1e-20) this.power = 0;
      if (this.power > target2) x *= Math.sqrt(target2 / this.power);

      // 2. Look-ahead limiter. Required gain for this sample:
      const a = x < 0 ? -x : x;
      const need = a > ceiling ? ceiling / a : 1;

      // Sliding minimum of `need` over the last L samples.
      while (this.count > 0 && dq[(this.tail + cap - 1) % cap] >= need) {
        this.tail = (this.tail + cap - 1) % cap;
        this.count--;
      }
      dq[this.tail] = need;
      dqIdx[this.tail] = this.n;
      this.tail = (this.tail + 1) % cap;
      this.count++;
      if (dqIdx[this.head] <= this.n - L) {
        this.head = (this.head + 1) % cap;
        this.count--;
      }
      const m = dq[this.head];

      // Release smoothing; never above the sliding minimum.
      this.rel += (1 - this.rel) * this.releaseCoef;
      if (this.rel > m) this.rel = m;

      // Box average over L samples turns steps into ramps that finish in time.
      this.boxSum += this.rel - box[this.boxPos];
      box[this.boxPos] = this.rel;
      this.boxPos = this.boxPos + 1 === L ? 0 : this.boxPos + 1;
      if (++this.sinceResum >= 4096) {
        let s = 0;
        for (let k = 0; k < L; k++) s += box[k];
        this.boxSum = s;
        this.sinceResum = 0;
      }
      const g = this.boxSum / L;

      // Delay the signal by L-1 so the gain is already down when a peak arrives.
      let y;
      if (D === 0) y = x;
      else {
        y = delay[this.delayPos];
        delay[this.delayPos] = x;
        this.delayPos = this.delayPos + 1 === D ? 0 : this.delayPos + 1;
      }
      y *= g;

      // 3. Hard clip.
      if (y > ceiling) {
        if (y > ceiling * 1.000001) this.clips++;
        y = ceiling;
      } else if (y < -ceiling) {
        if (y < -ceiling * 1.000001) this.clips++;
        y = -ceiling;
      }
      output[i] = y;
      this.n++;
    }
    if (this.n > 1e12) {
      // Rebase the sample counter; deque indices move with it.
      for (let k = 0; k < cap; k++) dqIdx[k] -= this.n - L;
      this.n = L;
    }
  }
}
