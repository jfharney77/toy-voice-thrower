import test from "node:test";
import assert from "node:assert/strict";
import { sine, vowel, impulse, silence, concat, run, SR } from "../helpers/signals.js";
import {
  peakFrequency, pitchByAutocorrelation, formantPeaks, correlationAtLag, maxJump, allFinite, peak, rms,
} from "../helpers/analysis.js";
import { VoiceShifter } from "../../src/audio/dsp/voice-shifter.js";
import { PitchDetector } from "../../src/audio/dsp/pitch-detector.js";

function shifter(params) {
  const s = new VoiceShifter(SR);
  s.setParams(params);
  // Let a mode change settle before the measured signal starts.
  run(s, silence(0.2));
  return s;
}

const within = (actual, expected, tol, label) =>
  assert.ok(Math.abs(actual - expected) / expected <= tol, `${label}: expected ${expected}, got ${actual.toFixed(2)}`);

test("pitch detector tracks sines and a vowel", () => {
  for (const f of [82, 110, 220, 330, 440]) {
    const d = new PitchDetector(SR);
    const x = sine(f, 0.3);
    for (const v of x) d.push(v);
    assert.ok(d.voiced, `${f} Hz should be voiced`);
    within(SR / d.period, f, 0.01, `${f} Hz`);
  }
  const d = new PitchDetector(SR);
  for (const v of vowel(120, 0.3)) d.push(v);
  assert.ok(d.voiced);
  within(SR / d.period, 120, 0.01, "vowel");
});

test("pitch detector calls noise and silence unvoiced", async () => {
  const { noise } = await import("../helpers/signals.js");
  const d = new PitchDetector(SR);
  let voicedFrames = 0, frames = 0;
  for (const v of noise(0.5, 0.3)) if (d.push(v)) { frames++; if (d.voiced) voicedFrames++; }
  assert.ok(voicedFrames / frames < 0.05, `noise voiced in ${voicedFrames}/${frames} frames`);
  const d2 = new PitchDetector(SR);
  for (const v of silence(0.2)) d2.push(v);
  assert.equal(d2.voiced, false);
});

test("mode A: 220 Hz sine at ratio 1.5 comes out at 330 Hz within 1%", () => {
  const out = run(shifter({ pitchRatio: 1.5, mode: "granular" }), sine(220, 1.5));
  within(peakFrequency(out, { from: 12000 }), 330, 0.01, "granular up");
  const down = run(shifter({ pitchRatio: 0.7, mode: "granular" }), sine(220, 1.5));
  within(peakFrequency(down, { from: 12000 }), 154, 0.01, "granular down");
});

test("mode B: pitch 1.5, formant 1.0 moves the fundamental and keeps formants", () => {
  // 100 Hz and 150 Hz both have harmonics on 600 and 1200, so the formant
  // reading is not biased by where harmonics happen to fall.
  const input = vowel(100, 2, [600, 1200], 0.4, SR, 250);
  const out = run(shifter({ pitchRatio: 1.5, formantRatio: 1, mode: "psola" }), input);
  const f0 = pitchByAutocorrelation(out, { from: 24000 });
  within(f0, 150, 0.02, "fundamental");
  const [f1, f2] = formantPeaks(out, f0, { from: 24000 });
  within(f1, 600, 0.05, "F1");
  within(f2, 1200, 0.05, "F2");
});

test("mode B: pitch 1.0, formant 0.8 keeps the fundamental and lowers formants", () => {
  const input = vowel(100, 2, [500, 1500], 0.4, SR, 250);
  const out = run(shifter({ pitchRatio: 1, formantRatio: 0.8, mode: "psola" }), input);
  const f0 = pitchByAutocorrelation(out, { from: 24000 });
  within(f0, 100, 0.02, "fundamental");
  const [f1, f2] = formantPeaks(out, f0, { from: 24000 });
  within(f1, 400, 0.08, "F1");
  within(f2, 1200, 0.08, "F2");
});

test("mode B: pitch down keeps formants too", () => {
  const input = vowel(150, 2, [600, 1200], 0.4, SR, 250);
  const out = run(shifter({ pitchRatio: 2 / 3, formantRatio: 1, mode: "psola" }), input);
  const f0 = pitchByAutocorrelation(out, { from: 24000 });
  within(f0, 100, 0.02, "fundamental");
  const [f1, f2] = formantPeaks(out, f0, { from: 24000 });
  within(f1, 600, 0.05, "F1");
  within(f2, 1200, 0.05, "F2");
});

for (const mode of ["granular", "psola"]) {
  test(`${mode}: reported latency matches the measured impulse delay and is at most 40 ms`, () => {
    const s = shifter({ pitchRatio: 1, formantRatio: 1, mode });
    const out = run(s, impulse(0.2, 1000));
    let at = 0;
    for (let i = 0; i < out.length; i++) if (Math.abs(out[i]) > Math.abs(out[at])) at = i;
    assert.ok(Math.abs(at - 1000 - s.latencySamples) <= 128, `delay ${at - 1000} vs reported ${s.latencySamples}`);
    assert.ok(s.latencySamples <= 0.04 * SR, `latency ${s.latencySamples} samples`);
  });

  test(`${mode}: ratio 1.0 is a clean delayed copy`, () => {
    const s = shifter({ pitchRatio: 1, formantRatio: 1, mode });
    const input = vowel(130, 1);
    const out = run(s, input);
    const c = correlationAtLag(input, out, s.latencySamples);
    assert.ok(c > 0.99, `correlation ${c}`);
  });

  test(`${mode}: switching presets during a sustained tone does not click`, () => {
    const s = shifter({ pitchRatio: 1.5, formantRatio: 1.2, mode });
    const input = sine(200, 2, 0.3);
    const out = new Float32Array(input.length);
    const steps = [
      { pitchRatio: 0.7, formantRatio: 0.8 },
      { pitchRatio: 1, formantRatio: 1 },
      { pitchRatio: 1.8, formantRatio: 1.3, mode: mode === "psola" ? "granular" : "psola" },
      { pitchRatio: 0.6, formantRatio: 0.7, mode },
    ];
    const seg = Math.floor(input.length / (steps.length + 1) / 128) * 128;
    for (let i = 0, k = 0; i < input.length; i += 128) {
      if (i > 0 && i % seg === 0 && k < steps.length) s.setParams(steps[k++]);
      const n = Math.min(128, input.length - i);
      s.process(input.subarray(i, i + n), out.subarray(i, i + n), n);
    }
    assert.ok(maxJump(out) < 0.1, `largest jump ${maxJump(out)}`);
    assert.ok(allFinite(out));
  });

  test(`${mode}: silence in gives silence out, with no NaN after 60 s of zeros`, () => {
    const s = shifter({ pitchRatio: 1.4, formantRatio: 0.8, mode });
    run(s, vowel(120, 0.5));
    const out = run(s, silence(60));
    assert.ok(allFinite(out));
    assert.equal(peak(out, SR), 0);
  });

  test(`${mode}: shifted speech keeps a sensible level`, () => {
    const input = vowel(140, 1.5);
    for (const pitchRatio of [0.6, 0.8, 1.3, 1.9]) {
      const out = run(shifter({ pitchRatio, formantRatio: 1, mode }), input);
      const ratio = rms(out, 24000) / rms(input, 24000);
      assert.ok(ratio > 0.5 && ratio < 1.6, `ratio ${pitchRatio}: level x${ratio.toFixed(2)}`);
    }
  });
}

test("works at 44.1 kHz and with odd block sizes", () => {
  const s = new VoiceShifter(44100);
  s.setParams({ pitchRatio: 1.5, mode: "psola" });
  const input = vowel(100, 1.5, [600, 1200], 0.4, 44100, 250);
  const out = run(s, input, 441);
  const f0 = pitchByAutocorrelation(out, { from: 30000, sr: 44100 });
  within(f0, 150, 0.02, "fundamental at 44.1k");
});
