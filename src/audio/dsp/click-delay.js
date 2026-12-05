// Delay meter maths: make a short chirp, and find when each one arrives in a
// microphone capture by normalised cross-correlation.

export const CLICK_COUNT = 5;
export const CLICK_SPACING_SEC = 0.6;

// A 5 ms chirp from 800 to 3200 Hz. It stays inside the band that even a
// Bluetooth speaker in phone-call mode can reproduce.
export function makeClick(sampleRate, ms = 5, f0 = 800, f1 = 3200) {
  const n = Math.round((sampleRate * ms) / 1000);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    phase += (2 * Math.PI * (f0 + (f1 - f0) * t)) / sampleRate;
    out[i] = Math.sin(phase) * (0.5 - 0.5 * Math.cos(2 * Math.PI * t));
  }
  return out;
}

// capture: mic samples. clickStarts: sample index in the capture at which each
// click was sent. Returns per-click delays (seconds, null where not heard),
// their median, and whether enough clicks were heard to trust it.
export function findClickDelays(capture, sampleRate, clickStarts, click, { maxDelaySec = 0.55, minQuality = 6 } = {}) {
  const maxLag = Math.round(maxDelaySec * sampleRate);
  const n = click.length;
  let clickEnergy = 0;
  for (let i = 0; i < n; i++) clickEnergy += click[i] * click[i];
  const delays = [];
  const corr = new Float32Array(maxLag + 1);
  for (const start of clickStarts) {
    if (start < 0 || start + maxLag + n > capture.length) {
      delays.push(null);
      continue;
    }
    let best = 0;
    let bestLag = -1;
    let sumAbs = 0;
    for (let lag = 0; lag <= maxLag; lag++) {
      let s = 0;
      const base = start + lag;
      for (let i = 0; i < n; i++) s += capture[base + i] * click[i];
      const a = s < 0 ? -s : s;
      corr[lag] = a;
      sumAbs += a;
      if (a > best) {
        best = a;
        bestLag = lag;
      }
    }
    // How far the peak stands above the typical correlation in this window.
    const typical = sumAbs / (maxLag + 1) + 1e-12;
    let segEnergy = 0;
    for (let i = 0; i < n; i++) segEnergy += capture[start + bestLag + i] ** 2;
    const shape = best / Math.sqrt(clickEnergy * segEnergy + 1e-20);
    delays.push(best / typical >= minQuality && shape >= 0.3 ? bestLag / sampleRate : null);
  }
  const heard = delays.filter((d) => d !== null).sort((a, b) => a - b);
  const ok = heard.length >= Math.ceil(clickStarts.length * 0.6);
  const median = heard.length ? heard[heard.length >> 1] : null;
  // Clicks that disagree with the median by more than 30 ms are reflections or noise.
  const consistent = heard.filter((d) => Math.abs(d - median) <= 0.03).length;
  return { delays, medianSec: ok && consistent >= 3 ? median : null, heard: heard.length, ok: ok && consistent >= 3 };
}

export function describeDelay(totalMs, targetMs = 250) {
  const rounded = Math.round(totalMs / 10) * 10;
  if (totalMs <= targetMs) return `About ${rounded} ms. That will feel live.`;
  if (totalMs <= targetMs * 1.6) return `About ${rounded} ms. The toy will sound slightly behind you.`;
  return `About ${rounded} ms. The toy will be noticeably behind you; speak softly so your own voice is not heard first.`;
}
