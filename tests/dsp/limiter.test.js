import test from "node:test";
import assert from "node:assert/strict";
import { sine, square, impulse, noise, concat, silence, run, SR } from "../helpers/signals.js";
import { peak, rms, db, allFinite } from "../helpers/analysis.js";
import { Limiter } from "../../src/audio/dsp/limiter.js";

const CEIL = Math.pow(10, -12 / 20);

test("no output sample ever exceeds the ceiling", () => {
  const loud = [
    sine(440, 1, 1),
    square(200, 1, 1),
    noise(1, CEIL * 10),
    concat(silence(0.1), impulse(0.01, 0, 1), silence(0.1), impulse(0.01, 5, -1), silence(0.1)),
  ];
  for (const x of loud) {
    const out = run(new Limiter(SR), x);
    assert.ok(peak(out) <= CEIL + 1e-7, `peak ${peak(out)}`);
  }
});

test("the limiter, not the hard clip, does the work", () => {
  for (const x of [sine(300, 1, 1), square(200, 1, 1), noise(1, 1), impulse(0.1, 50, 1)]) {
    const lim = new Limiter(SR);
    run(lim, x);
    assert.equal(lim.clips, 0);
  }
});

test("a signal 6 dB under the ceiling passes unchanged apart from the delay", () => {
  const lim = new Limiter(SR);
  const x = sine(440, 1, CEIL / 2);
  const out = run(lim, x);
  const d = lim.latencySamples;
  assert.ok(d <= 0.003 * SR + 1);
  let err = 0;
  for (let i = d; i < out.length; i++) err = Math.max(err, Math.abs(out[i] - x[i - d]));
  assert.ok(err < 1e-6, `max error ${err}`);
});

test("a sudden +20 dB step is held under the ceiling with no overshoot", () => {
  const x = concat(sine(500, 0.5, CEIL * 0.5), sine(500, 0.5, CEIL * 5));
  const out = run(new Limiter(SR, { rmsCapDb: 0 }), x);
  assert.ok(peak(out) <= CEIL + 1e-7);
  // And it is not simply muted: the loud part sits near the ceiling.
  assert.ok(peak(out, SR * 0.8) > CEIL * 0.8);
});

test("sustained loud input settles to at most -20 dBFS RMS within 1 s", () => {
  for (const x of [sine(300, 2, 1), noise(2, 1), square(150, 2, 0.8)]) {
    const out = run(new Limiter(SR), x);
    const level = db(rms(out, SR, 2 * SR));
    assert.ok(level <= -20, `settled at ${level.toFixed(2)} dBFS`);
    assert.ok(level > -23, `over-corrected to ${level.toFixed(2)} dBFS`);
  }
});

test("gain recovers after a loud burst", () => {
  const quiet = CEIL / 4;
  const x = concat(sine(400, 0.05, 1), sine(400, 1, quiet));
  const out = run(new Limiter(SR, { rmsCapDb: 0 }), x);
  assert.ok(peak(out, SR * 0.6) > quiet * 0.98);
});

test("NaN or Infinity input yields silence, not NaN", () => {
  const x = sine(440, 0.2, 0.1);
  x[100] = NaN;
  x[200] = Infinity;
  x[300] = -Infinity;
  const lim = new Limiter(SR);
  const out = run(lim, x);
  assert.ok(allFinite(out));
  assert.equal(lim.faults, 3);
  assert.ok(peak(out) <= CEIL);
});

test("silence stays silent and finite for a long time", () => {
  const lim = new Limiter(SR);
  run(lim, noise(0.2, 1));
  const out = run(lim, silence(20));
  assert.ok(allFinite(out));
  assert.equal(peak(out, SR), 0);
});
