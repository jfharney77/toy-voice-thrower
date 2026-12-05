// The output end of the graph: everything audible joins `bus`, passes the
// master volume, then the safety limiter. This module makes the only
// connection to the speaker in the whole app.

import { DEFAULT_CEILING_DB } from "./dsp/limiter.js";

export const VOLUME_MIN_DB = -30;
export const DEFAULT_VOLUME = 0.35;
export const CEILING = Math.pow(10, DEFAULT_CEILING_DB / 20);

export const volumeToGain = (v) => Math.pow(10, (VOLUME_MIN_DB * (1 - Math.min(1, Math.max(0, v)))) / 20);

export class Output {
  constructor(ctx) {
    this.ctx = ctx;
    this.bus = new GainNode(ctx, { gain: 1 });
    this.master = new GainNode(ctx, { gain: volumeToGain(DEFAULT_VOLUME) });
    this.limiter = new AudioWorkletNode(ctx, "limiter-processor", {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers",
    });
    // Post-limiter tap for meters and tests. Nothing audible hangs off it.
    this.tap = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 });
    this.bus.connect(this.master).connect(this.limiter);
    this.limiter.connect(this.tap);
    this.limiter.connect(ctx.destination);
    this.volume = DEFAULT_VOLUME;
    this.onFault = null;
    this.limiter.port.onmessage = (e) => {
      if (e.data.type === "fault" && this.onFault) this.onFault(e.data.count);
    };
  }

  setVolume(v, rampSec = 0.03) {
    this.volume = Math.min(1, Math.max(0, v));
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(volumeToGain(this.volume), t, rampSec / 3);
  }

  // Input that skips the volume control: only for the loudness setup tone,
  // which has to show the loudest the app can ever be.
  get ceilingInput() {
    return this.limiter;
  }

  // Largest absolute sample at the speaker over the last ~40 ms.
  peak() {
    const buf = (this._buf ||= new Float32Array(this.tap.fftSize));
    this.tap.getFloatTimeDomainData(buf);
    let p = 0;
    for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
    return p;
  }
}
