// Backstop against acoustic feedback in hands-free mode.
// Every 50 ms it looks at the spectrum of what is being sent to the toy.
// A single narrow peak that holds most of the energy and persists is a howl:
// it gets a notch filter. If notches run out, or the level keeps climbing
// for a second, it reports a trip so the app can drop to hold-to-talk.

import { FFT } from "./fft.js";
import { Biquad } from "./biquad.js";
import { nextPow2 } from "./ring-buffer.js";

export const MAX_NOTCHES = 4;

export class HowlSuppressor {
  constructor(sampleRate, { notchQ = 30, releaseSec = 10, persistFrames = 5 } = {}) {
    this.sampleRate = sampleRate;
    this.size = nextPow2(Math.round(sampleRate * 0.04));
    this.hop = Math.round(sampleRate * 0.05);
    this.fft = new FFT(this.size);
    this.ring = new Float32Array(this.size);
    this.ringPos = 0;
    this.re = new Float64Array(this.size);
    this.im = new Float64Array(this.size);
    this.pow = new Float32Array(this.size / 2);
    this.sorted = new Float32Array(this.size / 2);
    this.window = new Float32Array(this.size);
    for (let i = 0; i < this.size; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.size);
    this.binHz = sampleRate / this.size;
    this.loBin = Math.ceil(100 / this.binHz);
    this.hiBin = Math.min(this.size / 2 - 3, Math.floor(8000 / this.binHz));
    this.notchQ = notchQ;
    this.releaseFrames = Math.round(releaseSec / 0.05);
    this.persistFrames = persistFrames;
    this.notches = [];
    for (let i = 0; i < MAX_NOTCHES; i++) this.notches.push({ filter: new Biquad(), active: false, freq: 0, age: 0 });
    this.gateOpen = true;
    this.levels = new Float32Array(5);
    this.reset();
  }

  reset() {
    this.ring.fill(0);
    this.sinceHop = 0;
    this.candBin = -1;
    this.candDb = -200;
    this.candCount = 0;
    this.levels.fill(-200);
    this.blockMax = -200;
    this.blockN = 0;
    this.tripped = null;
    for (const n of this.notches) {
      n.active = false;
      n.filter.reset();
    }
  }

  get notchCount() {
    let c = 0;
    for (const n of this.notches) if (n.active) c++;
    return c;
  }

  process(buf, n = buf.length) {
    for (const notch of this.notches) if (notch.active) notch.filter.process(buf, n);
    const size = this.size;
    for (let i = 0; i < n; i++) {
      this.ring[this.ringPos] = buf[i];
      this.ringPos = this.ringPos + 1 === size ? 0 : this.ringPos + 1;
      if (++this.sinceHop >= this.hop) {
        this.sinceHop = 0;
        this._analyse();
      }
    }
  }

  _analyse() {
    const { size, re, im, pow, sorted, ring, window } = this;
    let energy = 0;
    for (let i = 0, p = this.ringPos; i < size; i++) {
      const v = ring[p];
      re[i] = v * window[i];
      im[i] = 0;
      energy += v * v;
      if (++p === size) p = 0;
    }
    const levelDb = 10 * Math.log10(energy / size + 1e-20);

    for (const notch of this.notches) {
      if (notch.active && ++notch.age > this.releaseFrames) {
        notch.active = false;
        notch.filter.reset();
      }
    }

    // Loudest level in each quarter second. Four rises in a row adding up to
    // 12 dB or more is a loop building up, even if the sound has gaps in it.
    if (levelDb > this.blockMax) this.blockMax = levelDb;
    if (++this.blockN >= 5) {
      const h = this.levels;
      h.copyWithin(0, 1);
      h[h.length - 1] = this.gateOpen ? this.blockMax : -200;
      this.blockMax = -200;
      this.blockN = 0;
      let rising = h[0] > -200 && h[4] > -40;
      for (let k = 1; k < 5 && rising; k++) if (h[k] < h[k - 1] + 2) rising = false;
      if (rising && h[4] - h[0] >= 12) this.tripped = "rising";
    }

    if (!this.gateOpen || levelDb < -50) {
      this.candCount = 0;
      return;
    }

    this.fft.forward(re, im);
    let total = 0;
    let peakBin = this.loBin;
    for (let i = this.loBin; i <= this.hiBin; i++) {
      const p = re[i] * re[i] + im[i] * im[i];
      pow[i] = p;
      total += p;
      if (p > pow[peakBin]) peakBin = i;
    }
    const count = this.hiBin - this.loBin + 1;
    for (let i = 0; i < count; i++) sorted[i] = pow[this.loBin + i];
    const view = sorted.subarray(0, count);
    view.sort();
    const median = view[count >> 1];
    let around = 0;
    for (let i = Math.max(this.loBin, peakBin - 2); i <= Math.min(this.hiBin, peakBin + 2); i++) around += pow[i];
    const peakDb = 10 * Math.log10(pow[peakBin] + 1e-30);
    const isCandidate = peakDb - 10 * Math.log10(median + 1e-30) >= 15 && around / (total + 1e-30) >= 0.6;

    if (!isCandidate) {
      this.candCount = 0;
      return;
    }
    if (Math.abs(peakBin - this.candBin) <= 2 && peakDb >= this.candDb - 3) this.candCount++;
    else this.candCount = 1;
    this.candBin = peakBin;
    this.candDb = peakDb;

    if (this.candCount >= this.persistFrames) {
      const a = Math.log(pow[peakBin - 1] + 1e-30);
      const b = Math.log(pow[peakBin] + 1e-30);
      const c = Math.log(pow[peakBin + 1] + 1e-30);
      const freq = (peakBin + (0.5 * (a - c)) / (a - 2 * b + c)) * this.binHz;
      this._placeNotch(freq);
      this.candCount = 0;
    }
  }

  _placeNotch(freq) {
    for (const n of this.notches) {
      if (n.active && Math.abs(n.freq - freq) < freq / this.notchQ) {
        n.age = 0; // it came back at the same place; keep the notch
        return;
      }
    }
    const free = this.notches.find((n) => !n.active);
    if (!free) {
      this.tripped = "notches";
      return;
    }
    free.filter.notch(this.sampleRate, freq, this.notchQ);
    free.filter.reset();
    free.freq = freq;
    free.age = 0;
    free.active = true;
  }
}
