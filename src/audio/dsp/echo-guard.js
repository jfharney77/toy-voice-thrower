// Detects the toy's own sound looping through the mic in hands-free mode.
// It compares the loudness pattern of the mic with the loudness pattern of
// what was sent to the toy one loop-delay earlier. A live speaker does not
// match their own past that closely; an echo does.

const RING = 256; // 10 ms frames, 2.56 s
const WINDOW = 150;
const PLATEAU = 250; // frames: 2.5 s

export class EchoGuard {
  constructor({ threshold = 0.8 } = {}) {
    this.inRing = new Float32Array(RING);
    this.outRing = new Float32Array(RING);
    this.openRing = new Uint8Array(RING);
    this.threshold = threshold;
    this.delayFrames = 20;
    this.reset();
  }

  reset() {
    this.inRing.fill(0);
    this.outRing.fill(0);
    this.openRing.fill(0);
    this.f = 0;
    this.hits = 0;
    this.lastCorrelation = 0;
    this.tripped = null;
  }

  setDelay(seconds) {
    this.delayFrames = Math.max(2, Math.min(90, Math.round(seconds * 100)));
  }

  // Loudest recent output frame around one loop-delay ago: what the mic is
  // probably hearing from the toy right now.
  expectedReturn() {
    let m = 0;
    const centre = this.f - this.delayFrames;
    for (let k = centre - 10; k <= centre + 3; k++) {
      const idx = Math.min(k, this.f - 1);
      const v = this.outRing[((idx % RING) + RING) % RING];
      if (v > m) m = v;
    }
    return m;
  }

  push(inRms, outRms, gateOpen) {
    const i = this.f % RING;
    this.inRing[i] = inRms;
    this.outRing[i] = outRms;
    this.openRing[i] = gateOpen ? 1 : 0;
    this.f++;
    if (this.f % 10 === 0 && this.f >= PLATEAU && this._plateau()) {
      this.tripped = "sustained";
      return;
    }
    if (this.f % 10 !== 0 || this.f < WINDOW + this.delayFrames + 4) return;

    let open = 0;
    for (let k = 1; k <= WINDOW; k++) open += this.openRing[(this.f - k) % RING];
    if (open < WINDOW * 0.8) {
      this.hits = 0;
      return;
    }
    let best = -1;
    for (let lag = this.delayFrames - 3; lag <= this.delayFrames + 3; lag++) {
      if (lag < 1) continue;
      const c = this._corr(lag);
      if (c > best) best = c;
    }
    this.lastCorrelation = best;
    if (best >= this.threshold) {
      if (++this.hits >= 2) this.tripped = "echo";
    } else this.hits = 0;
  }

  // The mic has been at one steady, audible level for 2.5 s with the gate
  // open. Speech never holds that still; a saturated feedback loop does.
  _plateau() {
    let lo = Infinity;
    let hi = 0;
    for (let k = 1; k <= PLATEAU; k++) {
      const i = (this.f - k) % RING;
      if (!this.openRing[i]) return false;
      const v = this.inRing[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return lo > 1e-3 && hi / lo < 1.6;
  }

  _corr(lag) {
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let k = 1; k <= WINDOW; k++) {
      const x = this.inRing[(this.f - k) % RING];
      const y = this.outRing[(this.f - k - lag + RING) % RING];
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    }
    const n = WINDOW;
    const cov = sxy - (sx * sy) / n;
    const vx = sxx - (sx * sx) / n;
    const vy = syy - (sy * sy) / n;
    // Too quiet to matter, or too flat to compare.
    if (sx / n < 0.003 || vx <= 1e-12 || vy <= 1e-12) return 0;
    return cov / Math.sqrt(vx * vy);
  }
}
