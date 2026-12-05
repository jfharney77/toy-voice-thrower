// Mode B: pitch-synchronous overlap-add. Grains one pitch period apart are
// re-laid at the target period (changing pitch, keeping formants), and each
// grain is resampled by the formant ratio (moving formants, keeping pitch).
// Unvoiced sound and silence pass through with the same delay.

import { nextPow2 } from "./ring-buffer.js";
import { PitchDetector } from "./pitch-detector.js";

export class PsolaShifter {
  constructor(sampleRate, { minHz = 70, maxHz = 500 } = {}) {
    this.sampleRate = sampleRate;
    this.det = new PitchDetector(sampleRate, { minHz, maxHz });
    this.pMax = Math.ceil(sampleRate / minHz);
    this.pMin = Math.floor(sampleRate / maxHz);
    this.L = 2 * this.pMax + 4;
    this.defaultP = Math.round(sampleRate * 0.005);

    const inSize = nextPow2(this.L + 2 * this.pMax + 16);
    this.inBuf = new Float32Array(inSize);
    this.inMask = inSize - 1;
    const olaSize = nextPow2(2 * this.pMax + 16);
    this.ola = new Float32Array(olaSize);
    this.olaMask = olaSize - 1;

    this.pitchRatio = 1;
    this.formantRatio = 1;
    this.wetStep = 1 / (0.01 * sampleRate);
    this.holdFrames = 4;
    this.reset();
  }

  // Delay of the pass-through path. Voiced, shifted speech arrives up to one
  // pitch period later than this, because grains are taken at or before the
  // nominal position.
  get latencySamples() {
    return this.L;
  }

  reset() {
    this.inBuf.fill(0);
    this.ola.fill(0);
    this.det.reset();
    this.t = 0;
    this.nextMark = this.L;
    this.prevSpacing = this.defaultP;
    this.prevC = -1e12;
    this.prevVoiced = false;
    this.P = this.defaultP;
    this.voiced = false;
    this.hold = 0;
    this.wet = this._wetTarget();
  }

  setRatios(pitchRatio, formantRatio = 1) {
    this.pitchRatio = pitchRatio;
    this.formantRatio = formantRatio;
  }

  _wetTarget() {
    return Math.abs(this.pitchRatio - 1) > 1e-3 || Math.abs(this.formantRatio - 1) > 1e-3 ? 1 : 0;
  }

  _updatePitch() {
    const d = this.det;
    if (d.voiced) {
      this.P = Math.min(this.pMax, Math.max(this.pMin, d.period));
      this.voiced = true;
      this.hold = this.holdFrames;
    } else if (this.hold > 0) {
      this.hold--;
    } else {
      this.voiced = false;
    }
  }

  _grain() {
    const voiced = this.voiced;
    const P = voiced ? this.P : this.defaultP;
    const pr = voiced ? this.pitchRatio : 1;
    const fr = voiced ? this.formantRatio : 1;
    const mark = this.nextMark;
    const p = mark - this.L;

    let c = p;
    if (voiced && this.prevVoiced) {
      const n = Math.floor((p - this.prevC) / P);
      if (n >= 0 && n <= 4) c = this.prevC + n * P;
    }

    const spacing = P / pr;
    const hMax = Math.min(P, P / fr);
    const hl = Math.max(1, Math.min(this.prevSpacing, hMax));
    const hr = Math.max(1, Math.min(spacing, hMax));
    // Pitching down leaves gaps between grains; make up some of the level.
    const gain = Math.min(1.5, Math.sqrt(spacing / hr));

    const inBuf = this.inBuf;
    const inMask = this.inMask;
    const ola = this.ola;
    const olaMask = this.olaMask;
    const j0 = Math.ceil(mark - hl);
    const j1 = Math.floor(mark + hr);
    for (let j = j0; j <= j1; j++) {
      const x = j - mark;
      const w = x < 0 ? 0.5 + 0.5 * Math.cos((Math.PI * x) / hl) : 0.5 + 0.5 * Math.cos((Math.PI * x) / hr);
      const pos = c + x * fr;
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const a = inBuf[i0 & inMask];
      const b = inBuf[(i0 + 1) & inMask];
      ola[j & olaMask] += gain * w * (a + (b - a) * frac);
    }

    this.prevC = c;
    this.prevSpacing = spacing;
    this.prevVoiced = voiced;
    this.nextMark = mark + spacing;
  }

  process(input, output, n = input.length) {
    const inBuf = this.inBuf;
    const inMask = this.inMask;
    const ola = this.ola;
    const olaMask = this.olaMask;
    const L = this.L;
    const pMax = this.pMax;
    const wetTarget = this._wetTarget();
    let wet = this.wet;
    let t = this.t;
    for (let i = 0; i < n; i++) {
      const x = input[i];
      inBuf[t & inMask] = x;
      if (this.det.push(x)) this._updatePitch();
      while (t >= this.nextMark - Math.min(this.prevSpacing, pMax)) this._grain();

      if (wet < wetTarget) wet = Math.min(wetTarget, wet + this.wetStep);
      else if (wet > wetTarget) wet = Math.max(wetTarget, wet - this.wetStep);

      const k = t & olaMask;
      const y = ola[k];
      ola[k] = 0;
      const dry = inBuf[(t - L) & inMask];
      output[i] = dry + wet * (y - dry);
      t++;
    }
    this.t = t;
    this.wet = wet;
    // Keep the sample clock small so float precision never degrades.
    if (t > 1e9) {
      const big = Math.max(inMask, olaMask) + 1;
      const base = (Math.floor(t / big) - 4) * big;
      this.t -= base;
      this.nextMark -= base;
      this.prevC -= base;
    }
  }
}
