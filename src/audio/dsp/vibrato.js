// Vibrato: a short delay whose length wobbles. Ghost and trembly voices.

import { DelayLine } from "./ring-buffer.js";

export const VIBRATO_MAX_MS = 5;

export class Vibrato {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.line = new DelayLine(Math.ceil((sampleRate * VIBRATO_MAX_MS * 2) / 1000) + 8);
    this.phase = 0;
    this.rateHz = 5;
    this.depthTarget = 0; // samples
    this.depth = 0;
    this.coef = 1 - Math.exp(-1 / (0.02 * sampleRate));
  }

  setParams(p) {
    if (!p) {
      this.depthTarget = 0;
      return;
    }
    this.rateHz = p.rateHz;
    this.depthTarget = (Math.min(VIBRATO_MAX_MS, p.depthMs) * this.sampleRate) / 1000;
  }

  get active() {
    return this.depthTarget > 0 || this.depth > 0.01;
  }

  // Extra delay this stage adds on average.
  get latencySamples() {
    return this.depthTarget > 0 ? Math.round(this.depthTarget) : 0;
  }

  process(buf, n) {
    if (!this.active) {
      if (this.depth !== 0) {
        this.depth = 0;
        this.line.reset();
      }
      return;
    }
    const inc = (2 * Math.PI * this.rateHz) / this.sampleRate;
    let { phase, depth } = this;
    const line = this.line;
    for (let i = 0; i < n; i++) {
      depth += (this.depthTarget - depth) * this.coef;
      line.write(buf[i]);
      buf[i] = line.read(depth * (1 + Math.sin(phase)));
      phase += inc;
      if (phase > 6.283185307) phase -= 6.283185307;
    }
    this.phase = phase;
    this.depth = depth;
  }
}
