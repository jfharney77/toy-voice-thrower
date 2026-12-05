// The shifter the rest of the app talks to. Wraps both modes, smooths ratio
// changes over about 20 ms, and crossfades when the mode changes.

import { GranularShifter } from "./granular-shifter.js";
import { PsolaShifter } from "./psola-shifter.js";

const CHUNK = 64;

export class VoiceShifter {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.shifters = {
      granular: new GranularShifter(sampleRate),
      psola: new PsolaShifter(sampleRate),
    };
    this.mode = "granular";
    this.pendingMode = null;
    this.warm = 0;
    this.xf = 0;
    this.xfLen = Math.round(sampleRate * 0.02);
    this.target = { pitch: 1, formant: 1 };
    this.cur = { pitch: 1, formant: 1 };
    this.coef = 1 - Math.exp(-CHUNK / (0.007 * sampleRate));
    this.a = new Float32Array(CHUNK);
    this.b = new Float32Array(CHUNK);
  }

  get latencySamples() {
    return this.shifters[this.pendingMode || this.mode].latencySamples;
  }

  reset() {
    this.shifters.granular.reset();
    this.shifters.psola.reset();
    this.pendingMode = null;
    this.cur.pitch = this.target.pitch;
    this.cur.formant = this.target.formant;
  }

  setParams({ pitchRatio, formantRatio, mode } = {}) {
    if (Number.isFinite(pitchRatio)) this.target.pitch = Math.min(2, Math.max(0.5, pitchRatio));
    if (Number.isFinite(formantRatio)) this.target.formant = Math.min(2, Math.max(0.5, formantRatio));
    if (mode === "granular" || mode === "psola") {
      if (mode === this.mode) {
        this.pendingMode = null;
      } else if (mode !== this.pendingMode) {
        this.pendingMode = mode;
        const s = this.shifters[mode];
        s.setRatios(this.cur.pitch, this.cur.formant);
        s.reset();
        this.warm = s.latencySamples + 256;
        this.xf = 0;
      }
    }
  }

  _smooth(key) {
    const d = this.target[key] - this.cur[key];
    this.cur[key] = Math.abs(d) < 1e-4 ? this.target[key] : this.cur[key] + d * this.coef;
  }

  process(input, output, n = input.length) {
    for (let start = 0; start < n; start += CHUNK) {
      const len = Math.min(CHUNK, n - start);
      this._smooth("pitch");
      this._smooth("formant");
      const inChunk = input.subarray(start, start + len);
      const active = this.shifters[this.mode];
      active.setRatios(this.cur.pitch, this.cur.formant);
      active.process(inChunk, this.a, len);

      if (this.pendingMode) {
        const pending = this.shifters[this.pendingMode];
        pending.setRatios(this.cur.pitch, this.cur.formant);
        pending.process(inChunk, this.b, len);
        for (let i = 0; i < len; i++) {
          let g = 0;
          if (this.warm > 0) this.warm--;
          else g = Math.min(1, ++this.xf / this.xfLen);
          output[start + i] = this.a[i] + g * (this.b[i] - this.a[i]);
        }
        if (this.xf >= this.xfLen) {
          this.mode = this.pendingMode;
          this.pendingMode = null;
        }
      } else {
        for (let i = 0; i < len; i++) output[start + i] = this.a[i];
      }
    }
  }
}
