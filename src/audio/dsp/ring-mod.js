// Ring modulator: multiply by a sine. Robot and alien voices.

export class RingMod {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.phase = 0;
    this.hz = 60;
    this.mixTarget = 0;
    this.mix = 0;
    this.coef = 1 - Math.exp(-1 / (0.01 * sampleRate));
  }

  setParams(p) {
    if (!p) {
      this.mixTarget = 0;
      return;
    }
    this.hz = p.hz;
    this.mixTarget = p.mix;
  }

  get active() {
    return this.mixTarget > 0 || this.mix > 1e-4;
  }

  process(buf, n) {
    if (!this.active) {
      this.mix = 0;
      return;
    }
    const inc = (2 * Math.PI * this.hz) / this.sampleRate;
    let { phase, mix } = this;
    for (let i = 0; i < n; i++) {
      mix += (this.mixTarget - mix) * this.coef;
      buf[i] *= 1 - mix + mix * Math.sin(phase);
      phase += inc;
      if (phase > 6.283185307) phase -= 6.283185307;
    }
    this.phase = phase;
    this.mix = mix;
  }
}
