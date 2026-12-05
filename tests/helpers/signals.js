// Deterministic test signals.

import { Biquad } from "../../src/audio/dsp/biquad.js";

export const SR = 48000;

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function sine(freq, seconds, amp = 0.5, sr = SR) {
  const out = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

export function square(freq, seconds, amp = 1, sr = SR) {
  const out = sine(freq, seconds, 1, sr);
  for (let i = 0; i < out.length; i++) out[i] = out[i] >= 0 ? amp : -amp;
  return out;
}

export function impulse(seconds, at = 0, amp = 1, sr = SR) {
  const out = new Float32Array(Math.round(seconds * sr));
  out[at] = amp;
  return out;
}

export function noise(seconds, amp = 0.5, seed = 7, sr = SR) {
  const r = rng(seed);
  const out = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = amp * (2 * r() - 1);
  return out;
}

export function bandNoise(seconds, amp = 0.3, lo = 300, hi = 3000, seed = 11, sr = SR) {
  const out = noise(seconds, 1, seed, sr);
  const hp = new Biquad().bandpass(sr, Math.sqrt(lo * hi), Math.sqrt(lo * hi) / (hi - lo));
  hp.process(out);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= amp / peak;
  return out;
}

// Pulse train through fixed formant resonators: a synthetic vowel.
// f0 may be a number or a function of time in seconds.
export function vowel(f0, seconds, formants = [700, 1200, 2600], amp = 0.4, sr = SR, bw = 90) {
  const n = Math.round(seconds * sr);
  const src = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const f = typeof f0 === "function" ? f0(i / sr) : f0;
    phase += f / sr;
    if (phase >= 1) {
      phase -= 1;
      src[i] = 1;
    }
  }
  const out = new Float32Array(n);
  for (const fc of formants) {
    const bp = new Biquad().bandpass(sr, fc, fc / bw);
    const tmp = Float32Array.from(src);
    bp.process(tmp);
    for (let i = 0; i < n; i++) out[i] += tmp[i];
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < n; i++) out[i] *= amp / peak;
  return out;
}

// Vowel segments with pitch glides, noise bursts and gaps. Deterministic.
export function speechLike(seconds, amp = 0.4, seed = 3, sr = SR) {
  const r = rng(seed);
  const out = new Float32Array(Math.round(seconds * sr));
  const vowels = [[700, 1200, 2600], [300, 2300, 3000], [500, 900, 2500], [400, 1900, 2600]];
  let pos = Math.round(0.05 * sr);
  while (pos < out.length) {
    const kind = r();
    const dur = 0.12 + r() * 0.25;
    const len = Math.min(out.length - pos, Math.round(dur * sr));
    let seg;
    if (kind < 0.7) {
      const f0a = 110 + r() * 90;
      const f0b = f0a * (0.85 + r() * 0.3);
      seg = vowel((t) => f0a + ((f0b - f0a) * t) / dur, len / sr, vowels[Math.floor(r() * vowels.length)], amp, sr);
    } else {
      seg = noise(len / sr, amp * 0.3, Math.floor(r() * 1e6) + 1, sr);
      const hp = new Biquad().bandpass(sr, 4500, 1.2);
      hp.process(seg);
    }
    const fade = Math.min(Math.round(0.01 * sr), len >> 1);
    for (let i = 0; i < len; i++) {
      let g = 1;
      if (i < fade) g = i / fade;
      else if (i > len - fade) g = (len - i) / fade;
      out[pos + i] = seg[i] * g;
    }
    pos += len + Math.round((0.02 + r() * 0.12) * sr);
  }
  return out;
}

export function concat(...parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function silence(seconds, sr = SR) {
  return new Float32Array(Math.round(seconds * sr));
}

// Run a block processor over a whole signal in render-quantum-sized blocks.
export function run(proc, input, block = 128) {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += block) {
    const n = Math.min(block, input.length - i);
    proc.process(input.subarray(i, i + n), out.subarray(i, i + n), n);
  }
  return out;
}
