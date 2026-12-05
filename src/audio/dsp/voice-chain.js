// Everything that happens to the voice inside the worklet, as one pure class:
// talk gate (held button, or the hands-free voice gate) -> shifter -> ring
// modulator -> vibrato -> bit crusher -> whisper -> preset gain -> howl
// notches. It also keeps 10 ms loudness frames of its input and output for
// meters, calibration and the echo guard.

import { VoiceShifter } from "./voice-shifter.js";
import { RingMod } from "./ring-mod.js";
import { Vibrato } from "./vibrato.js";
import { BitCrusher } from "./bit-crusher.js";
import { Whisper } from "./whisper.js";
import { VoiceGate } from "./voice-gate.js";
import { HowlSuppressor } from "./howl-detector.js";
import { EchoGuard } from "./echo-guard.js";
import { Biquad } from "./biquad.js";

const CHUNK = 128;
export const FRAME_LOG = 64;
// The gate compares a peak-following envelope with RMS frames; speech peaks
// run about 2.5x its RMS, and we want a 6 dB margin on top.
const RETURN_FACTOR = 5;
export const CALIBRATION_NOISE_RMS = 0.1;

export class VoiceChain {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.shifter = new VoiceShifter(sampleRate);
    this.ring = new RingMod(sampleRate);
    this.vibrato = new Vibrato(sampleRate);
    this.crush = new BitCrusher(sampleRate);
    this.whisper = new Whisper(sampleRate);
    this.gate = new VoiceGate(sampleRate);
    this.howl = new HowlSuppressor(sampleRate);
    this.guard = new EchoGuard();

    this.a = new Float32Array(CHUNK);
    this.b = new Float32Array(CHUNK);

    // Held-button gate.
    this.talk = false;
    this.inGain = 0;
    this.outGain = 0;
    this.inStep = 1 / (0.015 * sampleRate);
    this.outUp = 1 / (0.005 * sampleRate);
    this.outDown = 1 / (0.01 * sampleRate);
    this.outDelay = Math.round(0.02 * sampleRate);
    this.sinceRelease = 1e9;
    this.tail = 0;
    this.tailLen = sampleRate; // keep processing for 1 s after closing, to flush buffers

    this.gainTarget = 1;
    this.gain = 1;
    this.gainCoef = 1 - Math.exp(-1 / (0.01 * sampleRate));

    this.hf = { enabled: false, muted: false, threshold: 0.05, returnGain: 0, delaySec: 0.25 };
    this.measureOnly = false;
    this.tripped = null;

    // Calibration noise: band-limited, scaled to a known RMS.
    this.noiseOn = false;
    this.noiseGain = 0;
    this.noiseSeed = 0x1234567;
    this.noiseFilter = new Biquad().bandpass(sampleRate, 1000, 0.5);
    this.noiseScale = 1;
    {
      let s = 0;
      const N = Math.round(sampleRate * 0.5);
      for (let i = 0; i < N; i++) {
        const v = this._noise();
        s += v * v;
      }
      this.noiseScale = CALIBRATION_NOISE_RMS / Math.sqrt(s / N);
    }

    // 10 ms loudness frames.
    this.frameLen = Math.round(sampleRate / 100);
    this.frameN = 0;
    this.inAcc = 0;
    this.outAcc = 0;
    this.log = { in: new Float32Array(FRAME_LOG), out: new Float32Array(FRAME_LOG), count: 0 };
  }

  _noise() {
    let s = this.noiseSeed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.noiseSeed = s;
    return this.noiseFilter.processSample((s >>> 0) / 2147483648 - 1) * this.noiseScale;
  }

  get latencySamples() {
    return this.shifter.latencySamples + this.vibrato.latencySamples + (this.hf.enabled ? this.gate.latencySamples : 0);
  }

  get gateOpen() {
    return this.hf.enabled ? this.gate.open : this.talk;
  }

  get notchCount() {
    return this.howl.notchCount;
  }

  setPreset(p) {
    this.shifter.setParams(p.shifter || { pitchRatio: 1, formantRatio: 1, mode: "granular" });
    this.ring.setParams(p.ring);
    this.vibrato.setParams(p.vibrato);
    this.crush.setParams(p.crush);
    this.whisper.setParams(p.whisper);
    this.gainTarget = Math.pow(10, (p.gainDb || 0) / 20);
  }

  setTalk(on) {
    on = !!on;
    if (this.talk && !on) this.sinceRelease = 0;
    this.talk = on;
  }

  setHandsFree({ enabled, muted, threshold, returnGain, delaySec } = {}) {
    const hf = this.hf;
    if (threshold !== undefined) hf.threshold = threshold;
    if (returnGain !== undefined) hf.returnGain = returnGain;
    if (delaySec !== undefined) {
      hf.delaySec = delaySec;
      this.guard.setDelay(delaySec);
    }
    if (muted !== undefined) hf.muted = !!muted;
    if (enabled !== undefined && !!enabled !== hf.enabled) {
      hf.enabled = !!enabled;
      this.gate.reset();
      this.howl.reset();
      this.guard.reset();
      this.guard.setDelay(hf.delaySec);
      this.talk = false;
      this.inGain = 0;
      this.outGain = 0;
      if (hf.enabled) this.tripped = null;
    }
  }

  // "noise": play test noise. "measure": run the chain with the gate open but
  // send nothing out, to measure how the chain changes the level.
  setCalibration(mode) {
    this.noiseOn = mode === "noise";
    this.measureOnly = mode === "measure";
  }

  _trip(reason) {
    this.tripped = reason;
    this.setHandsFree({ enabled: false });
  }

  process(input, output, n = input.length) {
    for (let start = 0; start < n; start += CHUNK) {
      const len = Math.min(CHUNK, n - start);
      this._chunk(input, output, start, len);
    }
  }

  _chunk(input, output, start, len) {
    const a = this.a;
    const b = this.b;
    const hf = this.hf;
    let inSq = 0;
    for (let i = 0; i < len; i++) {
      let x = input[start + i];
      if (!(x - x === 0)) x = 0;
      a[i] = x;
      inSq += x * x;
    }

    let live;
    if (hf.enabled) {
      const gate = this.gate;
      gate.muted = hf.muted;
      gate.threshold = Math.max(hf.threshold, RETURN_FACTOR * hf.returnGain * this.guard.expectedReturn());
      gate.process(a, a, len);
      live = gate.gain > 0;
      if (gate.tripped) this._trip(gate.tripped);
    } else {
      const open = this.talk || this.measureOnly;
      let g = this.inGain;
      for (let i = 0; i < len; i++) {
        if (open) {
          if (g < 1) g = Math.min(1, g + this.inStep);
        } else if (g > 0) g = Math.max(0, g - this.inStep);
        a[i] *= g;
      }
      this.inGain = g;
      live = g > 0;
    }

    if (live) this.tail = this.tailLen;
    if (this.tail > 0) {
      this.tail -= len;
      this.shifter.process(a, b, len);
      this.ring.process(b, len);
      this.vibrato.process(b, len);
      this.crush.process(b, len);
      this.whisper.process(b, len);
      let g = this.gain;
      for (let i = 0; i < len; i++) {
        g += (this.gainTarget - g) * this.gainCoef;
        b[i] *= g;
      }
      this.gain = g;
    } else {
      b.fill(0, 0, len);
      this.gain = this.gainTarget;
    }

    if (hf.enabled) {
      this.howl.gateOpen = this.gate.open || this.gate.gain > 0;
      this.howl.process(b, len);
      if (this.howl.tripped) this._trip(this.howl.tripped);
    } else {
      // Held-button mode: an output gate so releasing the button silences the
      // toy promptly instead of waiting for the shifter to drain.
      const open = this.talk || this.measureOnly;
      let g = this.outGain;
      for (let i = 0; i < len; i++) {
        if (open) {
          if (g < 1) g = Math.min(1, g + this.outUp);
        } else {
          if (this.sinceRelease < this.outDelay) this.sinceRelease++;
          else if (g > 0) g = Math.max(0, g - this.outDown);
        }
        b[i] *= g;
      }
      this.outGain = g;
    }

    // Calibration noise, with a short fade so it never starts with a click.
    if (this.noiseOn || this.noiseGain > 0) {
      const step = 1 / (0.02 * this.sampleRate);
      for (let i = 0; i < len; i++) {
        if (this.noiseOn) this.noiseGain = Math.min(1, this.noiseGain + step);
        else this.noiseGain = Math.max(0, this.noiseGain - step);
        b[i] += this._noise() * this.noiseGain;
      }
    }

    let outSq = 0;
    for (let i = 0; i < len; i++) {
      const y = b[i];
      outSq += y * y;
      output[start + i] = this.measureOnly ? 0 : y;
    }

    // Loudness frames. Chunks do not line up with frames exactly; spreading a
    // chunk's energy over the frame it ends in is accurate enough at 10 ms.
    this.inAcc += inSq;
    this.outAcc += outSq;
    this.frameN += len;
    if (this.frameN >= this.frameLen) {
      const inRms = Math.sqrt(this.inAcc / this.frameN);
      const outRms = Math.sqrt(this.outAcc / this.frameN);
      this.inAcc = 0;
      this.outAcc = 0;
      this.frameN = 0;
      const log = this.log;
      if (log.count < FRAME_LOG) {
        log.in[log.count] = inRms;
        log.out[log.count] = outRms;
        log.count++;
      }
      this.guard.push(inRms, outRms, hf.enabled && this.gate.open);
      if (hf.enabled && this.guard.tripped) this._trip(this.guard.tripped);
    }
  }
}
