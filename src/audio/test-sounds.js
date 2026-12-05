// Sounds the app plays about itself: the loudness setup noise and the
// setup-check chime.

import { MIN_ATTACK } from "./synth/toolkit.js";

// Steady speech-shaped noise at the loudest level the app can ever produce.
// It goes straight into the limiter, past the volume control, so the parent
// can set the phone's own volume against the true maximum.
export function startCeilingNoise(engine, fadeSec = 2) {
  const ctx = engine.ctx;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 0x51ed270b;
  for (let i = 0; i < d.length; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    d[i] = (s >>> 0) / 2147483648 - 1;
  }
  const src = new AudioBufferSourceNode(ctx, { buffer: buf, loop: true });
  const shape = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 700, Q: 0.5 });
  const gain = new GainNode(ctx, { gain: 0 });
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(1, t + fadeSec);
  src.connect(shape).connect(gain).connect(engine.output.ceilingInput);
  src.start();
  return {
    stop() {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.2);
      src.stop(now + 0.25);
      setTimeout(() => gain.disconnect(), 400);
    },
  };
}

// A bright four-note chime with plenty of high end, so a speaker that has
// dropped to phone-call quality sounds obviously duller.
export function playChime(engine) {
  const ctx = engine.ctx;
  const t0 = ctx.currentTime + 0.05;
  const out = new GainNode(ctx, { gain: 0.35 });
  out.connect(engine.output.bus);
  [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
    const when = t0 + i * 0.16;
    const amp = new GainNode(ctx, { gain: 0 });
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(0.5, when + MIN_ATTACK);
    amp.gain.setTargetAtTime(0, when + MIN_ATTACK, 0.18);
    amp.connect(out);
    for (const [mult, g] of [[1, 1], [2, 0.5], [4, 0.35], [7, 0.25], [10, 0.15]]) {
      const osc = new OscillatorNode(ctx, { type: "sine", frequency: hz * mult });
      const og = new GainNode(ctx, { gain: g });
      osc.connect(og).connect(amp);
      osc.start(when);
      osc.stop(when + 1);
    }
  });
  setTimeout(() => out.disconnect(), 2500);
  return 1.6; // seconds until it has rung out
}
