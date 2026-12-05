// AudioWorklet wrapper around the safety limiter. This is the last node
// before the speaker.

import { Limiter } from "../dsp/limiter.js";

class LimiterProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.limiter = new Limiter(sampleRate);
    this.reported = 0;
  }

  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const input = inputs[0] && inputs[0][0];
    if (!input) {
      out.fill(0);
      return true;
    }
    this.limiter.process(input, out, out.length);
    if (this.limiter.faults !== this.reported) {
      this.reported = this.limiter.faults;
      this.port.postMessage({ type: "fault", count: this.reported });
    }
    return true;
  }
}

registerProcessor("limiter-processor", LimiterProcessor);
