import test from "node:test";
import assert from "node:assert/strict";
import { sine, silence, vowel, SR } from "../helpers/signals.js";
import { peak, rms, allFinite, spectrum, maxJump } from "../helpers/analysis.js";
import { RingMod } from "../../src/audio/dsp/ring-mod.js";
import { Vibrato } from "../../src/audio/dsp/vibrato.js";
import { BitCrusher } from "../../src/audio/dsp/bit-crusher.js";
import { Whisper } from "../../src/audio/dsp/whisper.js";
import { Biquad } from "../../src/audio/dsp/biquad.js";

const inPlace = (fx, x) => {
  const buf = Float32Array.from(x);
  for (let i = 0; i < buf.length; i += 128) fx.process(buf.subarray(i, i + 128), Math.min(128, buf.length - i));
  return buf;
};
const binOf = (hz, size) => Math.round((hz * size) / SR);

test("every effect is an exact bypass when off", () => {
  const x = vowel(120, 0.3);
  for (const Fx of [RingMod, Vibrato, BitCrusher, Whisper]) {
    const fx = new Fx(SR);
    fx.setParams(null);
    assert.deepEqual(inPlace(fx, x), x, Fx.name);
  }
});

test("ring modulator moves a tone to sum and difference frequencies", () => {
  const fx = new RingMod(SR);
  fx.setParams({ hz: 100, mix: 1 });
  const out = inPlace(fx, sine(1000, 1));
  const mag = spectrum(out, 16384, 16384);
  const at = (hz) => mag[binOf(hz, 16384)];
  assert.ok(at(900) > 20 * at(1000));
  assert.ok(at(1100) > 20 * at(1000));
});

test("vibrato wobbles pitch without changing level much", () => {
  const fx = new Vibrato(SR);
  fx.setParams({ rateHz: 6, depthMs: 2 });
  const x = sine(500, 1);
  const out = inPlace(fx, x);
  assert.ok(Math.abs(rms(out, SR / 2) / rms(x, SR / 2) - 1) < 0.05);
  const mag = spectrum(out, 16384, 16384);
  assert.ok(mag[binOf(506, 16384)] > 0.05 * mag[binOf(500, 16384)], "expected sidebands 6 Hz away");
});

test("bit crusher quantises to the requested step", () => {
  const fx = new BitCrusher(SR);
  fx.setParams({ rateHz: SR, bits: 4, mix: 1 });
  const out = inPlace(fx, sine(200, 0.5, 0.9));
  const step = Math.pow(2, -3);
  for (let i = SR / 4; i < out.length; i += 97) {
    const q = out[i] / step;
    assert.ok(Math.abs(q - Math.round(q)) < 1e-3, `sample ${out[i]} is not on the grid`);
  }
});

test("whisper follows the voice level and falls silent with it", () => {
  const fx = new Whisper(SR);
  fx.setParams({ mix: 1 });
  const loud = inPlace(fx, sine(200, 0.5, 0.5));
  assert.ok(rms(loud, SR / 4) > 0.05);
  const quiet = inPlace(fx, silence(1));
  assert.ok(peak(quiet, SR / 2) < 1e-4);
});

test("tonal effects stay finite and click-free when switched on and off mid-signal", () => {
  const x = sine(220, 1, 0.3);
  const cases = [
    [new RingMod(SR), { hz: 60, mix: 0.8 }],
    [new Vibrato(SR), { rateHz: 5, depthMs: 3 }],
  ];
  for (const [fx, params] of cases) {
    const buf = Float32Array.from(x);
    for (let i = 0, k = 0; i < buf.length; i += 128, k++) {
      if (k % 60 === 20) fx.setParams(params);
      if (k % 60 === 50) fx.setParams(null);
      fx.process(buf.subarray(i, i + 128), 128);
    }
    assert.ok(allFinite(buf));
    assert.ok(maxJump(buf) < 0.1, `${fx.constructor.name} jump ${maxJump(buf)}`);
  }
});

test("biquad notch removes its frequency and leaves others", () => {
  const f = new Biquad().notch(SR, 1000, 30);
  const at = Float32Array.from(sine(1000, 1));
  f.process(at);
  assert.ok(rms(at, SR / 2) < 0.01);
  const f2 = new Biquad().notch(SR, 1000, 30);
  const off = Float32Array.from(sine(1300, 1));
  f2.process(off);
  assert.ok(rms(off, SR / 2) > 0.33);
});
