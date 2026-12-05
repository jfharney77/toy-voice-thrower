// AudioWorklet wrapper around VoiceChain. All the audio logic is in the pure
// class; this file only moves samples and messages.

import { VoiceChain } from "../dsp/voice-chain.js";

class VoiceProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chain = new VoiceChain(sampleRate);
    this.silence = new Float32Array(128);
    this.sinceStatus = 0;
    this.statusEvery = Math.round(sampleRate * 0.1);
    this.capture = null;
    this.lastTrip = null;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    const chain = this.chain;
    if (m.type === "preset") chain.setPreset(m.preset);
    else if (m.type === "talk") chain.setTalk(m.on);
    else if (m.type === "handsfree") {
      chain.setHandsFree(m);
      if (m.enabled) this.lastTrip = null;
    } else if (m.type === "calibration") chain.setCalibration(m.mode);
    else if (m.type === "capture") {
      // Raw mic samples for the delay meter. Held in memory, sent once, never stored.
      this.capture = { data: new Float32Array(Math.round(m.seconds * sampleRate)), pos: 0, startFrame: -1 };
    }
  }

  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const n = out.length;
    let input = inputs[0] && inputs[0][0];
    if (!input || input.length !== n) {
      if (this.silence.length !== n) this.silence = new Float32Array(n);
      input = this.silence;
    }
    const chain = this.chain;
    chain.process(input, out, n);

    const cap = this.capture;
    if (cap) {
      if (cap.startFrame < 0) cap.startFrame = currentFrame;
      const room = Math.min(n, cap.data.length - cap.pos);
      cap.data.set(room === n ? input : input.subarray(0, room), cap.pos);
      cap.pos += room;
      if (cap.pos >= cap.data.length) {
        this.port.postMessage({ type: "capture", startFrame: cap.startFrame, samples: cap.data }, [cap.data.buffer]);
        this.capture = null;
      }
    }

    if (chain.tripped && chain.tripped !== this.lastTrip) {
      this.lastTrip = chain.tripped;
      this.port.postMessage({ type: "trip", reason: chain.tripped });
    }

    this.sinceStatus += n;
    if (this.sinceStatus >= this.statusEvery) {
      this.sinceStatus = 0;
      const log = chain.log;
      this.port.postMessage({
        type: "status",
        in: log.in.slice(0, log.count),
        out: log.out.slice(0, log.count),
        gateOpen: chain.gateOpen,
        handsFree: chain.hf.enabled,
        notches: chain.notchCount,
        latencySamples: chain.latencySamples,
      });
      log.count = 0;
    }
    return true;
  }
}

registerProcessor("voice-processor", VoiceProcessor);
