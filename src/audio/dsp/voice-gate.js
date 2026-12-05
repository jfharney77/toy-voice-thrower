// Hands-free voice gate. Opens when the mic envelope stays above a threshold,
// closes after it stays below. A look-ahead delay keeps the first syllable.
// Also watches for two signs that the toy is retriggering the gate.

export class VoiceGate {
  constructor(sampleRate, {
    lookaheadMs = 30, openMs = 20, holdMs = 250, attackMs = 5, releaseMs = 50,
    fadeInMs = 5, fadeOutMs = 10, maxOpenSec = 20, quickReopenMs = 300, maxQuickReopens = 6,
  } = {}) {
    this.sampleRate = sampleRate;
    this.look = Math.round((sampleRate * lookaheadMs) / 1000);
    this.buf = new Float32Array(this.look);
    this.openAfter = Math.round((sampleRate * openMs) / 1000);
    this.holdFor = Math.round((sampleRate * holdMs) / 1000);
    this.attack = 1 - Math.exp(-1 / ((attackMs / 1000) * sampleRate));
    this.release = 1 - Math.exp(-1 / ((releaseMs / 1000) * sampleRate));
    this.upStep = 1 / ((fadeInMs / 1000) * sampleRate);
    this.downStep = 1 / ((fadeOutMs / 1000) * sampleRate);
    this.maxOpen = maxOpenSec * sampleRate;
    this.quickReopen = Math.round((sampleRate * quickReopenMs) / 1000);
    this.maxQuickReopens = maxQuickReopens;
    this.threshold = 0.05;
    this.muted = false;
    this.forceOpen = false; // tests only
    this.reset();
  }

  get latencySamples() {
    return this.look;
  }

  reset() {
    this.buf.fill(0);
    this.pos = 0;
    this.env = 0;
    this.open = false;
    this.gain = 0;
    this.above = 0;
    this.below = 0;
    this.openRun = 0;
    this.sinceClose = 1e9;
    this.quick = 0;
    this.tripped = null;
  }

  process(input, output, n = input.length) {
    const thr = this.threshold;
    const closeThr = thr * 0.7;
    for (let i = 0; i < n; i++) {
      const x = input[i];
      const a = x < 0 ? -x : x;
      this.env += (a - this.env) * (a > this.env ? this.attack : this.release);

      if (this.muted) {
        this.open = false;
        this.above = 0;
      } else if (this.forceOpen) {
        this.open = true;
      } else if (!this.open) {
        if (this.env > thr) {
          if (++this.above >= this.openAfter) {
            this.open = true;
            this.below = 0;
            this.openRun = 0;
            this.quick = this.sinceClose < this.quickReopen ? this.quick + 1 : 0;
            if (this.quick > this.maxQuickReopens) this.tripped = "retrigger";
          }
        } else this.above = 0;
      } else if (this.env > closeThr) {
        this.below = 0;
      } else if (++this.below >= this.holdFor) {
        this.open = false;
        this.above = 0;
        this.sinceClose = 0;
      }

      if (this.open) {
        if (++this.openRun > this.maxOpen && !this.forceOpen) this.tripped = "open-too-long";
        if (this.gain < 1) this.gain = Math.min(1, this.gain + this.upStep);
      } else {
        this.sinceClose++;
        if (this.gain > 0) this.gain = Math.max(0, this.gain - this.downStep);
      }

      const delayed = this.buf[this.pos];
      this.buf[this.pos] = x;
      this.pos = this.pos + 1 === this.look ? 0 : this.pos + 1;
      output[i] = delayed * this.gain;
    }
    if (this.env < 1e-12) this.env = 0;
  }
}
