// Biquad filter with the standard audio-EQ-cookbook coefficient formulas.
// Used for howl notches in the worklet and to mirror native tone filters in tests.

export class Biquad {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
    this.z1 = 0; this.z2 = 0;
  }

  reset() {
    this.z1 = 0; this.z2 = 0;
  }

  _set(b0, b1, b2, a0, a1, a2) {
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }

  notch(sampleRate, freq, q) {
    const w = (2 * Math.PI * freq) / sampleRate;
    const alpha = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    return this._set(1, -2 * c, 1, 1 + alpha, -2 * c, 1 - alpha);
  }

  peaking(sampleRate, freq, q, gainDb) {
    const A = Math.pow(10, gainDb / 40);
    const w = (2 * Math.PI * freq) / sampleRate;
    const alpha = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    return this._set(1 + alpha * A, -2 * c, 1 - alpha * A, 1 + alpha / A, -2 * c, 1 - alpha / A);
  }

  lowShelf(sampleRate, freq, gainDb) {
    const A = Math.pow(10, gainDb / 40);
    const w = (2 * Math.PI * freq) / sampleRate;
    const c = Math.cos(w);
    const alpha = (Math.sin(w) / 2) * Math.SQRT2;
    const s = 2 * Math.sqrt(A) * alpha;
    return this._set(
      A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s),
      A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s
    );
  }

  highShelf(sampleRate, freq, gainDb) {
    const A = Math.pow(10, gainDb / 40);
    const w = (2 * Math.PI * freq) / sampleRate;
    const c = Math.cos(w);
    const alpha = (Math.sin(w) / 2) * Math.SQRT2;
    const s = 2 * Math.sqrt(A) * alpha;
    return this._set(
      A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s),
      A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s
    );
  }

  bandpass(sampleRate, freq, q) {
    const w = (2 * Math.PI * freq) / sampleRate;
    const alpha = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    return this._set(alpha, 0, -alpha, 1 + alpha, -2 * c, 1 - alpha);
  }

  processSample(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  process(buf, n = buf.length) {
    let z1 = this.z1, z2 = this.z2;
    const { b0, b1, b2, a1, a2 } = this;
    for (let i = 0; i < n; i++) {
      const x = buf[i];
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      buf[i] = y;
    }
    // Flush denormals so a silent input cannot leave the filter grinding.
    this.z1 = Math.abs(z1) < 1e-20 ? 0 : z1;
    this.z2 = Math.abs(z2) < 1e-20 ? 0 : z2;
  }
}
