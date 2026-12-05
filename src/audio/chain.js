// The voice path as Web Audio nodes: the voice worklet (gate, shifter and
// in-worklet effects), then native tone filters and the echo stage.

import { TONE_LOW_HZ, TONE_HIGH_HZ } from "./voices.js";

const T = 0.015; // smoothing time constant for parameter changes

export class VoicePath {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.worklet = new AudioWorkletNode(ctx, "voice-processor", {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers",
    });
    this.low = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: TONE_LOW_HZ, gain: 0 });
    this.peak = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1000, Q: 1, gain: 0 });
    this.high = new BiquadFilterNode(ctx, { type: "highshelf", frequency: TONE_HIGH_HZ, gain: 0 });
    this.dry = new GainNode(ctx, { gain: 1 });
    this.delay = new DelayNode(ctx, { maxDelayTime: 0.5, delayTime: 0.1 });
    this.feedback = new GainNode(ctx, { gain: 0 });
    this.damp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 3000 });
    this.wet = new GainNode(ctx, { gain: 0 });

    this.worklet.connect(this.low).connect(this.peak).connect(this.high);
    this.high.connect(this.dry).connect(destination);
    this.high.connect(this.delay);
    this.delay.connect(this.damp).connect(this.feedback).connect(this.delay);
    this.delay.connect(this.wet).connect(destination);
  }

  get input() {
    return this.worklet;
  }

  get port() {
    return this.worklet.port;
  }

  applyPreset(p) {
    const { shifter, ring, vibrato, crush, whisper, gainDb } = p;
    this.port.postMessage({ type: "preset", preset: { shifter, ring, vibrato, crush, whisper, gainDb } });
    const t = this.ctx.currentTime;
    const tone = p.tone || { lowShelfDb: 0, highShelfDb: 0, peakHz: 1000, peakDb: 0 };
    this.low.gain.setTargetAtTime(tone.lowShelfDb, t, T);
    this.high.gain.setTargetAtTime(tone.highShelfDb, t, T);
    this.peak.gain.setTargetAtTime(tone.peakDb, t, T);
    this.peak.frequency.setTargetAtTime(tone.peakHz, t, T);
    const space = p.space;
    if (space) {
      this.delay.delayTime.setTargetAtTime(space.delayMs / 1000, t, T);
      this.feedback.gain.setTargetAtTime(Math.min(0.7, space.feedback), t, T);
      this.wet.gain.setTargetAtTime(space.mix, t, T);
    } else {
      this.feedback.gain.setTargetAtTime(0, t, T);
      this.wet.gain.setTargetAtTime(0, t, T);
    }
  }
}
