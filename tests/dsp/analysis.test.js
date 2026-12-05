import test from "node:test";
import assert from "node:assert/strict";
import { sine, impulse, SR } from "../helpers/signals.js";
import { peakFrequency, pitchByAutocorrelation, delayByCrossCorrelation } from "../helpers/analysis.js";

test("peak frequency estimate is within 0.5% on known sines", () => {
  for (const f of [110, 220, 333.3, 1000, 2500]) {
    const est = peakFrequency(sine(f, 1));
    assert.ok(Math.abs(est - f) / f < 0.005, `${f} Hz measured as ${est}`);
  }
});

test("autocorrelation pitch estimate is within 0.5% on known sines", () => {
  for (const f of [80, 150, 220, 440]) {
    const est = pitchByAutocorrelation(sine(f, 0.5));
    assert.ok(Math.abs(est - f) / f < 0.005, `${f} Hz measured as ${est}`);
  }
});

test("delay estimate is exact on a shifted impulse", () => {
  const x = impulse(0.1, 100);
  for (const d of [0, 1, 37, 1000]) {
    const y = new Float32Array(x.length + 2000);
    y[100 + d] = 1;
    assert.equal(delayByCrossCorrelation(x, y, 1500), d);
  }
});
