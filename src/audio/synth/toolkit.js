// A small synthesis kit for the soundboard. Every sound in the app is built
// from these pieces; there are no audio files.
//
// Times are seconds relative to the sound's start. A "curve" is either a
// number or a list of [time, value] points joined by ramps.

export const MIN_ATTACK = 0.025; // nothing reaches full level faster: no startle
const RELEASE = 0.03;

const noiseBuffers = new WeakMap();
function noiseBuffer(ctx) {
  let buf = noiseBuffers.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 2), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 0x2545f491;
    for (let i = 0; i < d.length; i++) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      d[i] = (s >>> 0) / 2147483648 - 1;
    }
    noiseBuffers.set(ctx, buf);
  }
  return buf;
}

export const VOWELS = {
  a: [[800, 7, 1], [1150, 8, 0.5], [2900, 9, 0.15]],
  e: [[400, 7, 1], [2000, 9, 0.35], [2600, 9, 0.2]],
  i: [[300, 7, 1], [2300, 10, 0.3], [3000, 10, 0.2]],
  o: [[450, 7, 1], [800, 8, 0.45], [2830, 9, 0.08]],
  u: [[325, 7, 1], [700, 8, 0.3], [2700, 9, 0.05]],
  m: [[250, 5, 1], [1100, 6, 0.08], [2400, 8, 0.03]], // closed-mouth hum
};

export class Kit {
  constructor(ctx, dest, when, { rand = Math.random, onStart = null, onEnd = null } = {}) {
    this.ctx = ctx;
    this.dest = dest;
    this.when = when;
    this.rand = rand;
    this.onStart = onStart;
    this.onEnd = onEnd;
    // A few percent of variation so repeated taps do not sound mechanical.
    this.tune = 1 + (rand() - 0.5) * 0.06;
    this.pace = 1 + (rand() - 0.5) * 0.08;
    this.nodes = [];
    this.end = 0;
  }

  between(a, b) {
    return a + (b - a) * this.rand();
  }

  _curve(param, curve, at, { scale = 1, exp = false } = {}) {
    const t0 = this.when + at * this.pace;
    if (typeof curve === "number") {
      param.setValueAtTime(curve * scale, t0);
      return;
    }
    param.setValueAtTime(curve[0][1] * scale, t0 + curve[0][0] * this.pace);
    for (let i = 1; i < curve.length; i++) {
      const [t, v] = curve[i];
      const time = t0 + t * this.pace;
      if (exp && v > 0 && curve[i - 1][1] > 0) param.exponentialRampToValueAtTime(v * scale, time);
      else param.linearRampToValueAtTime(v * scale, time);
    }
  }

  // Amplitude envelope: always starts and ends at zero, with a soft attack.
  _amp(gain, dur) {
    let pts = typeof gain === "number" ? [[MIN_ATTACK, gain], [Math.max(MIN_ATTACK, dur - RELEASE), gain]] : gain.map((p) => [...p]);
    if (pts[0][1] !== 0 || pts[0][0] !== 0) {
      if (pts[0][0] < MIN_ATTACK) pts[0][0] = MIN_ATTACK;
      pts.unshift([0, 0]);
    } else if (pts.length > 1 && pts[1][0] < MIN_ATTACK) pts[1][0] = MIN_ATTACK;
    for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[i - 1][0]) pts[i][0] = pts[i - 1][0];
    const last = pts[pts.length - 1];
    if (last[1] !== 0) pts.push([Math.max(dur, last[0] + RELEASE), 0]);
    return pts;
  }

  _start(source, at, dur) {
    const t0 = this.when + at * this.pace;
    const t1 = t0 + dur * this.pace + 0.05;
    source.start(t0);
    source.stop(t1);
    if (this.onStart) this.onStart();
    source.onended = () => {
      if (this.onEnd) this.onEnd();
    };
    this.nodes.push(source);
    this.end = Math.max(this.end, at * this.pace + dur * this.pace + 0.05);
  }

  _lfo(rate, depth, target, at, dur) {
    const lfo = new OscillatorNode(this.ctx, { type: "sine", frequency: rate });
    const g = new GainNode(this.ctx, { gain: depth });
    lfo.connect(g).connect(target);
    this._start(lfo, at, dur);
  }

  _out({ gain = 0.5, at = 0, dur, tremolo = null, filter = null }) {
    const amp = new GainNode(this.ctx, { gain: 0 });
    this._curve(amp.gain, this._amp(gain, dur), at);
    let head = amp;
    if (filter) {
      const f = new BiquadFilterNode(this.ctx, { type: filter.type || "lowpass", Q: filter.Q || 1 });
      this._curve(f.frequency, filter.freq, at, { exp: true });
      f.connect(amp);
      head = f;
    }
    let tail = amp;
    if (tremolo) {
      const t = new GainNode(this.ctx, { gain: 1 - tremolo.depth / 2 });
      this._lfo(tremolo.rate, tremolo.depth / 2, t.gain, at, dur);
      amp.connect(t);
      tail = t;
    }
    tail.connect(this.dest);
    return head;
  }

  // One oscillator with pitch and level envelopes.
  tone({ type = "sine", freq, vibrato = null, fixedPitch = false, ...out }) {
    const osc = new OscillatorNode(this.ctx, { type });
    this._curve(osc.frequency, freq, out.at || 0, { scale: fixedPitch ? 1 : this.tune, exp: true });
    if (vibrato) this._lfo(vibrato.rate, vibrato.depth, osc.frequency, out.at || 0, out.dur);
    osc.connect(this._out(out));
    this._start(osc, out.at || 0, out.dur);
    return this;
  }

  // Filtered noise: breath, hiss, roar.
  noise(out) {
    const src = new AudioBufferSourceNode(this.ctx, { buffer: noiseBuffer(this.ctx), loop: true });
    src.connect(this._out(out));
    const t0 = this.when + (out.at || 0) * this.pace;
    src.start(t0, this.rand() * 1.5);
    src.stop(t0 + out.dur * this.pace + 0.05);
    if (this.onStart) this.onStart();
    src.onended = () => this.onEnd && this.onEnd();
    this.nodes.push(src);
    this.end = Math.max(this.end, (out.at || 0) * this.pace + out.dur * this.pace + 0.05);
    return this;
  }

  // A buzzy source through three vowel resonances: anything voice-like.
  // `formants` is a vowel name or [[freq-or-curve, Q, gain], ...].
  voice({ f0, formants = "a", type = "sawtooth", vibrato = null, breath = 0, ...out }) {
    const at = out.at || 0;
    const osc = new OscillatorNode(this.ctx, { type });
    this._curve(osc.frequency, f0, at, { scale: this.tune, exp: true });
    if (vibrato) this._lfo(vibrato.rate, vibrato.depth, osc.frequency, at, out.dur);
    const sum = this._out(out);
    const list = typeof formants === "string" ? VOWELS[formants] : formants;
    const mouths = [];
    for (const [freq, Q, g] of list) {
      const bp = new BiquadFilterNode(this.ctx, { type: "bandpass", Q });
      this._curve(bp.frequency, freq, at, { exp: true });
      const fg = new GainNode(this.ctx, { gain: g * 2.5 });
      osc.connect(bp).connect(fg).connect(sum);
      mouths.push(bp);
    }
    this._start(osc, at, out.dur);
    if (breath > 0) {
      const src = new AudioBufferSourceNode(this.ctx, { buffer: noiseBuffer(this.ctx), loop: true });
      const bg = new GainNode(this.ctx, { gain: breath });
      src.connect(bg);
      for (const bp of mouths) bg.connect(bp);
      const t0 = this.when + at * this.pace;
      src.start(t0, this.rand() * 1.5);
      src.stop(t0 + out.dur * this.pace + 0.05);
      if (this.onStart) this.onStart();
      src.onended = () => this.onEnd && this.onEnd();
      this.nodes.push(src);
    }
    return this;
  }

  stop(at) {
    for (const n of this.nodes) {
      try {
        n.stop(at);
      } catch {}
    }
  }
}
