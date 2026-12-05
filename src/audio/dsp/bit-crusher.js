// Bit crusher: hold samples (lower sample rate) and quantise (fewer bits).
// Toy-robot and walkie-talkie voices.

export class BitCrusher {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.rateDiv = 1;
    this.step = 0;
    this.mixTarget = 0;
    this.mix = 0;
    this.count = 0;
    this.held = 0;
    this.coef = 1 - Math.exp(-1 / (0.01 * sampleRate));
  }

  setParams(p) {
    if (!p) {
      this.mixTarget = 0;
      return;
    }
    // rateHz is the effective sample rate after crushing.
    this.rateDiv = Math.max(1, this.sampleRate / p.rateHz);
    this.step = Math.pow(2, 1 - p.bits);
    this.mixTarget = p.mix === undefined ? 1 : p.mix;
  }

  get active() {
    return this.mixTarget > 0 || this.mix > 1e-4;
  }

  process(buf, n) {
    if (!this.active) {
      this.mix = 0;
      return;
    }
    let { count, held, mix } = this;
    const { rateDiv, step } = this;
    for (let i = 0; i < n; i++) {
      mix += (this.mixTarget - mix) * this.coef;
      count += 1;
      if (count >= rateDiv) {
        count -= rateDiv;
        held = Math.round(buf[i] / step) * step;
      }
      buf[i] += mix * (held - buf[i]);
    }
    this.count = count;
    this.held = held;
    this.mix = mix;
  }
}
