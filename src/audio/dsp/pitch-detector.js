// Pitch detection with the McLeod normalised square difference function,
// run on a decimated copy of the signal to keep the cost small.

export class PitchDetector {
  constructor(sampleRate, { minHz = 70, maxHz = 500, hopMs = 5 } = {}) {
    this.sampleRate = sampleRate;
    this.decim = Math.max(1, Math.round(sampleRate / 12000));
    const dsRate = sampleRate / this.decim;
    this.tauMin = Math.max(2, Math.floor(dsRate / maxHz));
    this.tauMax = Math.ceil(dsRate / minHz);
    this.W = Math.ceil(this.tauMax * 1.5);
    this.N = this.W + this.tauMax + 2;
    this.ring = new Float32Array(this.N);
    this.ringPos = 0;
    this.scratch = new Float32Array(this.N);
    this.nsdf = new Float32Array(this.tauMax + 3);
    this.hop = Math.max(1, Math.round((dsRate * hopMs) / 1000));
    this.hopCount = 0;
    this.acc = 0;
    this.accN = 0;
    // Results of the latest analysis.
    this.period = 0; // in full-rate samples
    this.clarity = 0;
    this.voiced = false;
    this.rmsFloor = 0.003;
    this.clarityMin = 0.55;
  }

  reset() {
    this.ring.fill(0);
    this.ringPos = 0;
    this.hopCount = 0;
    this.acc = 0;
    this.accN = 0;
    this.period = 0;
    this.clarity = 0;
    this.voiced = false;
  }

  // Returns true when a new estimate is ready.
  push(x) {
    this.acc += x;
    if (++this.accN < this.decim) return false;
    this.ring[this.ringPos] = this.acc / this.decim;
    this.ringPos = (this.ringPos + 1) % this.N;
    this.acc = 0;
    this.accN = 0;
    if (++this.hopCount < this.hop) return false;
    this.hopCount = 0;
    this._analyse();
    return true;
  }

  _analyse() {
    const { N, W, tauMin, tauMax, scratch, nsdf } = this;
    for (let i = 0, p = this.ringPos; i < N; i++) {
      scratch[i] = this.ring[p];
      if (++p === N) p = 0;
    }
    const base = N - W;
    let e0 = 0;
    for (let i = 0; i < W; i++) e0 += scratch[base + i] * scratch[base + i];
    if (e0 / W < this.rmsFloor * this.rmsFloor) {
      this.voiced = false;
      this.clarity = 0;
      return;
    }
    const lo = tauMin - 1;
    const hi = tauMax + 1;
    let globalMax = 0;
    for (let tau = lo; tau <= hi; tau++) {
      let acf = 0;
      let et = 0;
      const off = base - tau;
      for (let i = 0; i < W; i++) {
        const a = scratch[off + i];
        acf += a * scratch[base + i];
        et += a * a;
      }
      const v = (2 * acf) / (e0 + et + 1e-12);
      nsdf[tau] = v;
      if (tau >= tauMin && tau <= tauMax && v > globalMax) globalMax = v;
    }
    if (globalMax < this.clarityMin) {
      this.voiced = false;
      this.clarity = globalMax;
      return;
    }
    // First local maximum close to the global one: avoids octave-down errors.
    const cut = 0.9 * globalMax;
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      const v = nsdf[tau];
      if (v >= cut && v >= nsdf[tau - 1] && v > nsdf[tau + 1]) {
        best = tau;
        break;
      }
    }
    if (best < 0) {
      this.voiced = false;
      this.clarity = globalMax;
      return;
    }
    const a = nsdf[best - 1];
    const b = nsdf[best];
    const c = nsdf[best + 1];
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    this.period = (best + shift) * this.decim;
    this.clarity = b;
    this.voiced = true;
  }
}
