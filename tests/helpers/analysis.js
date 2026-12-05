// Measurement helpers for tests.

import { FFT } from "../../src/audio/dsp/fft.js";
import { SR } from "./signals.js";

export function rms(x, from = 0, to = x.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, to - from));
}

export function peak(x, from = 0, to = x.length) {
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
}

export const db = (v) => 20 * Math.log10(Math.max(v, 1e-12));

export function maxJump(x, from = 1, to = x.length) {
  let m = 0;
  for (let i = Math.max(1, from); i < to; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1]));
  return m;
}

export function allFinite(x) {
  for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) return false;
  return true;
}

// Hann-windowed magnitude spectrum of x[from .. from+size).
export function spectrum(x, from, size) {
  const fft = new FFT(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    re[i] = (x[from + i] || 0) * w;
  }
  fft.forward(re, im);
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

// Frequency of the strongest spectral peak, with parabolic interpolation.
export function peakFrequency(x, { from = 0, size = 32768, sr = SR, lo = 20, hi = sr / 2 } = {}) {
  const mag = spectrum(x, from, size);
  const binHz = sr / size;
  let best = 1;
  for (let i = Math.max(1, Math.floor(lo / binHz)); i < Math.min(mag.length - 1, Math.ceil(hi / binHz)); i++) {
    if (mag[i] > mag[best]) best = i;
  }
  const a = Math.log(mag[best - 1] + 1e-20);
  const b = Math.log(mag[best] + 1e-20);
  const c = Math.log(mag[best + 1] + 1e-20);
  const shift = (0.5 * (a - c)) / (a - 2 * b + c);
  return (best + shift) * binHz;
}

// Fundamental by autocorrelation over [minHz, maxHz].
export function pitchByAutocorrelation(x, { from = 0, size = 8192, sr = SR, minHz = 60, maxHz = 600 } = {}) {
  const lo = Math.floor(sr / maxHz);
  const hi = Math.ceil(sr / minHz);
  const acf = new Float64Array(hi + 2);
  let e0 = 0;
  for (let i = 0; i < size; i++) e0 += x[from + i] * x[from + i];
  let globalMax = 0;
  for (let tau = lo - 1; tau <= hi + 1; tau++) {
    let s = 0;
    let e1 = 0;
    for (let i = 0; i < size; i++) {
      s += x[from + i] * x[from + i + tau];
      e1 += x[from + i + tau] * x[from + i + tau];
    }
    acf[tau] = (2 * s) / (e0 + e1 + 1e-20);
    if (tau >= lo && tau <= hi) globalMax = Math.max(globalMax, acf[tau]);
  }
  for (let tau = lo; tau <= hi; tau++) {
    if (acf[tau] >= 0.9 * globalMax && acf[tau] >= acf[tau - 1] && acf[tau] > acf[tau + 1]) {
      const a = acf[tau - 1], b = acf[tau], c = acf[tau + 1];
      return sr / (tau + (0.5 * (a - c)) / (a - 2 * b + c));
    }
  }
  return 0;
}

// Formant peaks of a harmonic sound: read the level at each harmonic of f0,
// then find local maxima of that envelope with parabolic interpolation in dB.
export function formantPeaks(x, f0, { from = 0, size = 32768, sr = SR, maxHz = 4000, count = 2 } = {}) {
  const mag = spectrum(x, from, size);
  const binHz = sr / size;
  const env = [];
  for (let h = 1; h * f0 < maxHz; h++) {
    const centre = Math.round((h * f0) / binHz);
    let m = 0;
    for (let i = centre - 3; i <= centre + 3; i++) m = Math.max(m, mag[i] || 0);
    env.push(20 * Math.log10(m + 1e-20));
  }
  const peaks = [];
  for (let i = 1; i < env.length - 1; i++) {
    if (env[i] > env[i - 1] && env[i] >= env[i + 1]) {
      const a = env[i - 1], b = env[i], c = env[i + 1];
      const shift = (0.5 * (a - c)) / (a - 2 * b + c);
      peaks.push({ hz: (i + 1 + shift) * f0, db: b });
    }
  }
  peaks.sort((p, q) => q.db - p.db);
  return peaks.slice(0, count).map((p) => p.hz).sort((p, q) => p - q);
}

// Lag (in samples) at which `y` best matches `x`. Positive: y is later.
export function delayByCrossCorrelation(x, y, maxLag) {
  let best = 0;
  let bestVal = -Infinity;
  const n = Math.min(x.length, y.length) - maxLag;
  for (let lag = 0; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += x[i] * y[i + lag];
    if (s > bestVal) {
      bestVal = s;
      best = lag;
    }
  }
  return best;
}

export function correlationAtLag(x, y, lag) {
  let sxy = 0, sxx = 0, syy = 0;
  const n = Math.min(x.length, y.length - lag);
  for (let i = 0; i < n; i++) {
    sxy += x[i] * y[i + lag];
    sxx += x[i] * x[i];
    syy += y[i + lag] * y[i + lag];
  }
  return sxy / Math.sqrt(sxx * syy + 1e-20);
}
